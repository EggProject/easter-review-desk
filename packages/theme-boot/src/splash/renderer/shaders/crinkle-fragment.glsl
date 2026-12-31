flat in vec2 s; flat in vec3 k; in vec3 e; out vec4 color;
void main(){ vec3 l = (1.-smoothstep(vec3(.0006),vec3(.0026),e))*k; color = vec4(clamp(.5+.5*s,0.,1.)/3., max(l.x,max(l.y,l.z)), 1./3.); }
