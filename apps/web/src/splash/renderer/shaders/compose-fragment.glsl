in vec2 uv; uniform sampler2D silhouette; uniform vec2 unit; uniform float strength, softness; out vec4 color;
vec2 gather(float radius){
  vec2 sum = vec2(0.); float lod = max(0., log2(radius*unit.y*float(textureSize(silhouette,0).y)*.45)), total = 0.;
  for (int i=0;i<28;i++){ float a=float(i)*2.39996, r=sqrt((float(i)+.5)/28.), w=1.-.75*r*r; sum += w*textureLod(silhouette, (uv-.5)/DROP_MARGIN+.5 + radius*r*unit*vec2(cos(a),sin(a)), lod).rg; total+=w; }
  return sum/total;
}
void main(){
  vec2 wide = gather(.16);
  float height = wide.r > .002 ? wide.g/wide.r/1.2 : 0.;
  float body = gather(clamp(height*softness, .006, .22)).r;
  float a = strength*(body*mix(1.,.5,clamp(height*2.2,0.,1.)) + wide.r*.16);
  color = vec4(vec3(.012,.012,.02)*a, min(a,.85));
}
