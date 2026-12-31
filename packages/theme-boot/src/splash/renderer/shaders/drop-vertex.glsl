layout(location=0) in vec3 position;
uniform mat4 view, body;
uniform vec4 plane; uniform vec3 toLight;
out float height;
void main(){
  vec4 w = body * vec4(position,1.);
  height = max(dot(w.xyz, plane.xyz) - plane.w, 0.);
  w.xyz -= toLight * height / dot(toLight, plane.xyz);
  gl_Position = view * w;
  gl_Position.xy /= DROP_MARGIN;
}
