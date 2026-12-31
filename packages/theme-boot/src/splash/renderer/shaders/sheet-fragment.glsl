precision highp sampler2DShadow;
in vec3 worldPosition, worldNormal, vShade, vDistance;
flat in vec3 vCrease;
in vec2 vRest;
uniform sampler2D print, crinkle;
uniform sampler2DShadow shadowMap;
uniform mat4 light;
uniform vec3 key, paperColor;
uniform vec4 printMap;
uniform float lit, shadowTexel, age;
out vec4 color;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec3 toLinear(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
// Large soft studio lights, seen in the sheen of the print. Their brightness falls off linearly with the angle,
// so every small change of the surface direction stays visible and no facet turns into a flat patch.
float lamp(vec3 r, vec3 toLamp, float reach){ return max(0., 1. - acos(clamp(dot(r, normalize(toLamp)), -1., 1.))/reach); }
float most(vec3 v){ return max(max(v.x, v.y), v.z); }
void main(){
  vec2 at = vRest*printMap.xy + printMap.zw;
  // At rest every texel lands on its own pixel, so no filter may soften it.
  if (lit <= 0.) { color = vec4(textureLod(print, at, 0.).rgb, 1.); return; }
  vec3 printed = texture(print, at).rgb;
  bool front = gl_FrontFacing;
  float facing = front ? 1. : -1.;
  vec3 V = normalize(vec3(0, 0, 1.55) - worldPosition), surface = normalize(worldNormal) * facing;
  // Crinkle normal in the frame of the rest sheet.
  vec3 px = dFdx(worldPosition), py = dFdy(worldPosition);
  vec2 ux = dFdx(vRest), uy = dFdy(vRest);
  float det = sign(ux.x*uy.y - uy.x*ux.y);
  vec3 T = (px*uy.y - py*ux.y)*det, B = (py*ux.x - px*uy.x)*det;
  float tl = max(length(T), length(B)) + 1e-9;
  float wear = vShade.z;
  vec2 large = vRest*2.3, small = vRest.yx*5.9+.37;
  float coarse = texture(crinkle, large).z, fine = texture(crinkle, small).z;
  // The slopes come from a blurred level, because paper bends over a small radius instead of a hard edge.
  vec2 tilt = (texture(crinkle, large, .6).xy - .5)*2.6 + (texture(crinkle, small, .4).xy - .5)*.9;
  float worn = smoothstep(.04,.55,wear);
  float amount = 1.15 * lit * (.02 + .06*age + .5*worn) * facing;
  // Paper fibres: a faint grain in every direction.
  vec2 fibre = vec2(noise(vRest*620.), noise(vRest*620.+71.)) + .6*vec2(noise(vRest*1500.+13.), noise(vRest*1500.+37.)) - .8;
  vec3 N = normalize(surface - (T*tilt.x + B*tilt.y)/tl*amount - (T*fibre.x + B*fibre.y)/tl*lit*(front ? .055 : .09));
  if (dot(N,V) < .04) N = normalize(N + V*(.04 - dot(N,V)));

  float grain = noise(vRest*900.)*.6 + noise(vRest*2100.)*.4;
  vec3 folded = smoothstep(vec3(.22), vec3(.8), vCrease);
  float line = most((1. - smoothstep(vec3(0.), vec3(.0006 + .0011*noise(vRest*260.)), vDistance)) * folded);
  float halo = most((1. - smoothstep(vec3(0.), vec3(.0045), vDistance)) * folded);
  float occlusion = front ? vShade.x : vShade.y;

  vec3 paper = toLinear(paperColor) * (.97 + .06*(grain-.5));
  vec3 albedo; float gloss, f0;
  if (front) {
    // Ink cracks where the paper was hurt most: at sharp points and on ridges that were folded again and again.
    // A ridge that was folded once stays dark, so most lines are only seen as a change of light.
    float broken = smoothstep(.25,.75, noise(vRest*420.)*.65 + noise(vRest*140.)*.35);
    float hurt = smoothstep(.34,.95, wear + .35*(noise(vRest*17.)-.5));
    float cracked = line*smoothstep(.25-.3*hurt, 1.1-.3*hurt, broken*.55 + noise(vRest*61.)*.45)*(.06 + .56*hurt*hurt);
    cracked += halo*halo*broken*.22*hurt*hurt;
    cracked = max(clamp(cracked, 0., .8), (coarse*.35 + fine*.1)*smoothstep(.6,1.,worn)*hurt*broken*lit);
    // The cut of a sheet is clean: a thin, even line of bare paper.
    vec2 inward = min(at, 1.-at) / printMap.xy;
    cracked = max(cracked, (1. - smoothstep(.0003, .0011, min(inward.x, inward.y)))*.3*lit);
    albedo = mix(toLinear(printed), paper*.85, cracked);
    gloss = mix(.42, .8, cracked); f0 = .055;
  } else {
    albedo = paper * (1. - .14*line - .06*halo - .08*coarse*worn);
    gloss = .78; f0 = .03;
  }
  vec3 H = normalize(key+V);
  float nl = max(dot(N,key),0.), nv = max(dot(N,V),.04), nh = max(dot(N,H),0.), shadow = 0.;
  if (nl > 0.) {
    vec3 q = (light * vec4(worldPosition + surface*.006, 1.)).xyz*.5+.5;
    float turn = 6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))));
    for (int i=0;i<24;i++){
      float a = float(i)*2.39996 + turn, r = sqrt((float(i)+.5)/24.)*shadowTexel;
      shadow += texture(shadowMap, vec3(q.xy + r*vec2(cos(a),sin(a)), q.z - .0012));
    }
    shadow = shadow/24.*smoothstep(0.,.22,nl);
  }
  float a2 = pow(gloss, 4.), k = gloss*gloss*.5;
  float D = a2 / (3.14159*pow(nh*nh*(a2-1.)+1., 2.)), G = 1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);
  float F = f0 + (1.-f0)*pow(1.-max(dot(V,H),0.),5.);
  vec3 lamplight = vec3(1.,.945,.86)*2.7;
  vec3 seen = albedo*lamplight*nl*shadow/1.6 + lamplight*D*G*F*nl*shadow*.85;
  // Paper lets a little light through.
  seen += albedo*lamplight*max(-dot(N,key),0.)*.05*occlusion;
  seen += albedo*(mix(vec3(.20,.18,.17), vec3(.42,.44,.49), .5+.5*N.y) * (.8+.35*N.z))*occlusion*(front ? .85 : .6);
  float Fv = f0 + (max(1.-gloss,f0)-f0)*pow(1.-nv,5.);
  vec3 r = reflect(-V,N);
  float window = lamp(r, vec3(-.55,.62,.56), 1.25), strip = lamp(r, vec3(.86,.28,.42), 1.05), sky = .5+.5*dot(r, normalize(vec3(-.35,.75,.45)));
  vec3 studio = vec3(1.,.95,.87)*window*window*1.5 + vec3(.78,.87,1.)*strip*strip*1.05 + mix(vec3(.07,.065,.065), vec3(.36,.37,.40), sky*sky);
  seen += studio*Fv*occlusion*mix(.55,1.,shadow)*(front?1.05:.5);
  // Cool rim from behind on the right.
  seen += vec3(.72,.82,1.)*(pow(1.-nv,3.)*max(dot(N,normalize(vec3(.8,.25,-.25))),0.))*occlusion*.3;
  seen = 1. - exp(-seen*1.25);
  seen = mix(seen*12.92, 1.055*pow(max(seen,0.),vec3(1./2.4))-.055, step(.0031308,seen));
  color = vec4(mix(printed, seen, lit), 1.);
}
