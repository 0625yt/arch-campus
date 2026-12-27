/** GLSL for the pal: clear jelly in three colours with its eyes printed on, and the tinted light it leaves on the floor. */
export const VERT = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float open_;
uniform mat4 view, model; uniform vec3 wob; uniform vec4 poke; uniform vec3 pokeDir; uniform float spin;
out vec3 at, nor, still; out float open;
vec3 soft(vec3 q){ // A finger sinks in and the skin around it swells; then the whole body sways.
  float d=length(q-poke.xyz)/.4; q+=pokeDir*poke.w*(exp(-d*d*2.6)-.22*exp(-(d-1.25)*(d-1.25)*7.));
  float k=1.+wob.x*(.35+q.z*.45), w=1./sqrt(max(k,.3)); q=vec3(q.x*w,q.y*w,q.z*k); q.xy+=wob.yz*q.z*q.z*.45;
  float c=cos(spin), s=sin(spin); return vec3(c*q.x-s*q.y,s*q.x+c*q.y,q.z); }
void main(){ vec3 q=(model*vec4(p,1.)).xyz, m=normalize(mat3(model)*n), a=normalize(cross(m,abs(m.z)<.9?vec3(0,0,1):vec3(1,0,0))), b=cross(m,a);
  vec3 o=soft(q), u=soft(q+a*.02)-o, v=soft(q+b*.02)-o; at=o; nor=normalize(cross(u,v)); if(dot(nor,m)<0.&&abs(spin)<.01) nor=-nor; still=q; open=open_; gl_Position=view*vec4(o,1.); }`;
const LIGHT = `
uniform vec3 eye;
float pane(vec3 r, vec3 d, vec2 half_, float edge){ vec3 s=normalize(cross(vec3(0,0,1),d)), t=cross(d,s); float f=dot(r,d); if(f<=0.) return 0.;
  vec2 q=vec2(dot(r,s),dot(r,t))/f; q=abs(q)-half_+.06; float k=length(max(q,0.))+min(max(q.x,q.y),0.)-.06; return smoothstep(edge,-edge,k); }
`;
export const BODY = `#version 300 es
precision highp float; in vec3 at, nor, still; in float open; out vec4 o; uniform vec3 top, waist, low; uniform float dark, mid;
uniform sampler2D eyes; uniform float faceRow, eyeSize; uniform vec3 seatO[2], seatX[2], seatZ[2]; ${LIGHT}
vec3 hue(float z){ float t=clamp((1.42-z)/1.4,0.,1.); return t<.5?mix(top,waist,smoothstep(0.,1.,t*2.)):mix(waist,low,smoothstep(0.,1.,t*2.-1.)); }
void main(){ vec3 n=normalize(nor), v=normalize(eye-at), r=reflect(-v,n), key=normalize(vec3(-.55,-.5,.8));
  float face=max(dot(n,v),0.), edge=1.-face;
  vec3 inward=refract(-v,n,.72), to=vec3(0.,.05,mid)-at;     // Look into the jelly: the view bends at the skin.
  float along=max(dot(to,inward),0.), miss=length(to-inward*along), heart=exp(-miss*miss*3.2)*smoothstep(.1,1.,face);
  vec3 near=hue(still.z-n.x*.16-n.z*.05), back=hue(still.z+inward.z*1.1+inward.x*.35+.1);  // The far wall shows through.
  vec3 c=mix(near,back,.42*smoothstep(.15,.9,face)); c=pow(c,vec3(1.22));
  c=mix(c,pow(c,vec3(1.7))*1.02,smoothstep(.3,.95,edge)*.7);                 // Deeper colour where there is more jelly to look through.
  float side=smoothstep(-.2,1.,dot(n,normalize(vec3(.75,-.1,-.45))));
  c=mix(c,mix(low,pow(low,vec3(1.5))*1.1,.5),side*.62);                        // The shaded side glows in the lowest colour.
  c=mix(c,mix(c,vec3(1.),.62),heart*.24);
  float pool=pow(max(dot(inward,-key),0.),2.5); 
  // Light that went through gathers in a crescent on the far side, just inside the edge.
  float ring=smoothstep(.25,.55,edge)*smoothstep(.95,.62,edge); c+=mix(low,vec3(1.),.5)*pool*(.12+ring*.75);
  c*=mix(pow(near,vec3(1.1))*.86,vec3(1.),smoothstep(0.,.8,open));
  c=mix(c,mix(near,vec3(1.),.72),pow(edge,3.2)*smoothstep(.5,-.7,dot(n,vec3(.8,0.,-.5)))*.9);   // Clear bright edge on the lit side.
  c=mix(c,mix(low,vec3(1.),.35),pow(edge,4.)*side*.6);
  float broad=pow(max(dot(n,normalize(key+v)),0.),9.), tight=pow(max(dot(n,normalize(key+v)),0.),60.);
  c=mix(c,vec3(1.),(broad*.3+tight*.75)*smoothstep(0.,.6,open));             // One soft lamp, up and to the left.
  float a=mix(.93,mix(.8,.95,dark),smoothstep(.25,1.,face)); a=clamp(a+broad*.2+tight*.3,0.,1.);
  vec3 col=pow(clamp(c,0.,1.),vec3(1./2.2));
  if(faceRow>=0.) for(int i=0;i<2;i++){ vec3 d=still-seatO[i]; vec2 q=vec2(dot(d,seatX[i]),-dot(d,seatZ[i]))/eyeSize;
    if(max(abs(q.x),abs(q.y))<1.48&&d.y<.35){ vec4 e=texture(eyes,vec2((q.x+1.5)/6.+float(i)*.5,(faceRow+(q.y+1.5)/3.)/9.)); col=mix(col,e.rgb/max(e.a,.001),e.a); a=mix(a,1.,e.a); } }
  o=vec4(col*a,a); }`;
export const FLOOR_VERT = `#version 300 es
precision highp float; uniform mat4 view; out vec2 uv; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; uv=q*.5+.5; gl_Position=view*vec4(q*2.6,0.,1.); }`;
export const FLOOR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map; uniform vec3 low; uniform float dark;
void main(){ float near=texture(map,uv).r, far=texture(map,uv-vec2(.03,.01)).g, a=clamp(near*.34+far*.34,0.,.6)*smoothstep(.53,.34,length(uv*2.-1.));
  // Clear things throw light as well as shade: a tinted glow in the middle of the shadow.
  vec3 tint=pow(low,vec3(1./2.2)), c=mix(tint*.72,tint*.2,dark); a*=.6; float lit=smoothstep(.36,.0,length((uv-vec2(.54,.5))*vec2(1.,1.5)*2.))*.5*(1.-near*.8); o=vec4(c*a+tint*lit*(1.-a),a+lit*(1.-a)); }`;
