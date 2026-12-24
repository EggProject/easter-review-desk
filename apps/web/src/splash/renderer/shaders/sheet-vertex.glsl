layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 restPosition;
layout(location=3) in vec3 edgeDistance;
layout(location=4) in vec3 crease;
layout(location=5) in vec3 shade; // front occlusion, back occlusion, wear
uniform mat4 view, body;
uniform vec4 press; // plane the ball is pressed against
out vec3 worldPosition, worldNormal, vShade, vDistance;
flat out vec3 vCrease;
out vec2 vRest;
void main(){
  vec4 w = body * vec4(position, 1.);
  float below = dot(w.xyz, press.xyz) - press.w;
  float soft = .012;
  float lifted = below > 6.*soft ? below : soft * log(1. + exp(below / soft));
  w.xyz += press.xyz * (lifted - below);
  worldPosition = w.xyz;
  worldNormal = mat3(body) * normal;
  vRest = restPosition; vDistance = edgeDistance; vCrease = crease; vShade = shade;
  gl_Position = view * w;
}
