in float height; out vec4 color; void main(){ color = vec4(1., clamp(height*1.2,0.,1.), 0., 1.); }
