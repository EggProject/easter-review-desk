layout(location=0) in vec2 position; layout(location=1) in vec2 slope; layout(location=2) in vec3 edge; layout(location=3) in vec3 weight;
flat out vec2 s; flat out vec3 k; out vec3 e; void main(){ s=slope; e=edge; k=weight; gl_Position=vec4(position*2.-1.,0.,1.); }
