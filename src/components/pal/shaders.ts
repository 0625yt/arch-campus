/** GLSL for the pal: a lump of clear jelly in three colours with an arch inside and its eyes printed on, and the tinted shade under it. */
export const VERT = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float open_;
uniform mat4 view, model; uniform vec3 wob; uniform vec4 poke; uniform vec3 pokeDir; 
out vec3 at, nor, still; out float open;
vec3 soft(vec3 q){ // A finger sinks in and the skin around it swells; then the whole body sways.
  float d=length(q-poke.xyz)/.4; q+=pokeDir*poke.w*(exp(-d*d*2.6)-.22*exp(-(d-1.25)*(d-1.25)*7.));
  float k=1.+wob.x*(.35+q.z*.45), w=1./sqrt(max(k,.3)); q=vec3(q.x*w,q.y*w,q.z*k); q.xy+=wob.yz*q.z*q.z*.45; return q; }
void main(){ vec3 q=(model*vec4(p,1.)).xyz, m=normalize(mat3(model)*n), a=normalize(cross(m,abs(m.z)<.9?vec3(0,0,1):vec3(1,0,0))), b=cross(m,a);
  vec3 o=soft(q), u=soft(q+a*.02)-o, v=soft(q+b*.02)-o; at=o; nor=normalize(cross(u,v)); if(dot(nor,m)<0.) nor=-nor; still=q; open=open_; gl_Position=view*vec4(o,1.); }`;
export const BODY = `#version 300 es
precision highp float; in vec3 at, nor, still; in float open; out vec4 o; uniform vec3 eye, top, waist, low, sway;
uniform sampler2D eyes; uniform float faceRow, eyeSize, lid, tall; uniform vec3 seatO[2], seatX[2], seatZ[2];
vec3 hue(float t){ return t<.5?mix(top,waist,smoothstep(0.,1.,t*2.)):mix(waist,low,smoothstep(0.,1.,t*2.-1.)); }
vec3 rich(vec3 c,float k){ float l=dot(c,vec3(.3,.59,.11)); return clamp(l+(c-l)*k,0.,1.); }
float arch(vec3 p){ // The arch it carries inside, standing on the floor of the belly.
  p=(p-sway*p.z)/(tall/1.86); p-=vec3(0.,.12,.6); float a=p.z>0.?length(p.xz):abs(p.x), leg=max(-p.z-.34,0.);
  return length(vec3(a-.45,p.y*.85,leg))-.13; }
void main(){ vec3 n=normalize(nor), v=normalize(eye-at), key=normalize(vec3(-.5,-.55,.72));
  float face=max(dot(n,v),0.), edge=1.-face, lit=dot(n,key), t=clamp((.86*tall-still.z+still.x*.2)/(.71*tall),0.,1.);
  vec3 base=hue(t), skin=rich(pow(base,vec3(1.25)),1.4);
  // Clear jelly: milk in the middle where you look through it, colour where the skin turns away.
  float turn=smoothstep(.1,.84,edge); vec3 c=mix(mix(base,vec3(1.),.74),base,smoothstep(0.,.5,turn)); c=mix(c,skin*.97,smoothstep(.4,1.,turn));
  // Follow the bent line of sight and keep the nearest it comes to the arch.
  vec3 d=refract(-v,n,.78), q=still, hit=q; float near=9.; for(int i=0;i<22;i++){ float s=arch(q); if(s<near){ near=s; hit=q; } q+=d*max(s*.8,.045); }
  float glow=smoothstep(.1,-.1,near)*mix(.35,1.,smoothstep(.1*tall,.5*tall,hit.z));
  vec3 heart=rich(pow(hue(clamp(1.02-hit.z/(.95*tall)+hit.x*.5,0.,1.)),vec3(1.7)),1.5); c=mix(c,heart,glow*.9);
  // Light gathers on the far side from the lamp, as it does in anything clear.
  c+=(1.-c)*pow(max(dot(n,-key),0.),1.5)*.55*(1.-turn*.35);
  c=mix(c,rich(pow(low,vec3(1.3)),1.35),smoothstep(.3,0.,still.z)*.45);
  c=mix(c,rich(pow(base,vec3(1.6)),1.4),(1.-smoothstep(.1,.95,open))*.8);
  // A window high on the shoulder with a crisp upper edge, and a hairline of light around the skin.
  vec3 r=reflect(-v,n); float pane=smoothstep(.62,.74,r.z)*smoothstep(1.,.8,r.z)*smoothstep(.75,-.35,r.x)*smoothstep(.12,.34,edge); c+=(1.-c)*pane*.5;
  c+=(1.-c)*pow(max(dot(n,normalize(key+v)),0.),60.)*.55;
  float a=mix(.95,1.,max(turn,glow));   // Any clearer and a dark page turns the milk grey.
  for(int i=0;i<2;i++){ vec3 d2=still-seatO[i]; vec2 q2=vec2(dot(d2,seatX[i]),-dot(d2,seatZ[i]))/eyeSize; q2.y/=lid; q2.x*=.8+.2*lid;
    if(max(abs(q2.x),abs(q2.y))<1.58&&d2.y<.35){ vec2 cell=vec2(float(i)*.5,faceRow/9.), k=vec2(6.4,28.8), uv=(q2+1.6)/k+cell;
      float rest=textureLod(eyes,(clamp(q2-vec2(.1,.22),-1.5,1.5)+1.6)/k+cell,4.6).a; c=mix(c,rich(c,1.6)*.86,rest*.5);
      vec4 e=texture(eyes,uv); c=mix(c,e.rgb/max(e.a,.001),e.a); a=max(a,e.a); } }
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)*.008;    // Hides banding in the long gradients.
  c=clamp(c,0.,1.); o=vec4(c*a,a); }`;
export const FLOOR_VERT = `#version 300 es
precision highp float; uniform mat4 view; out vec2 uv; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; uv=q*.5+.5; gl_Position=view*vec4(q*2.6,0.,1.); }`;
export const FLOOR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map; uniform vec3 low; uniform float dark;
void main(){ float near=texture(map,uv).r, far=texture(map,uv-vec2(.03,.01)).g, a=clamp(near*.34+far*.34,0.,.6)*smoothstep(.53,.34,length(uv*2.-1.));
  // Light that came through the jelly lands in its own shadow.
  float through=smoothstep(.34,.0,length((uv-vec2(.53,.485))*vec2(1.,2.1)))*(1.-dark*.6);
  vec3 c=mix(mix(low,vec3(.5,.48,.8),.18)*.8,low*.12,dark); c=mix(c,mix(low,vec3(1.),.25),through*.75); o=vec4(c*a,a)*.66; }`;
