// GLSL for the AI orb. Everything that moves is a function of uPhase (0..2π),
// and only integer multiples of it are used, so the animation loops seamlessly.

const noise = /* glsl */ `
float gauss(float x){ return exp(-x*x); } // pow() is undefined for negative bases
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
// 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT licence)
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
// A point travelling round a tilted circle: moves noise through space and returns home.
vec3 orbit(float phase, float offset, float radius){
  return radius*vec3(cos(phase+offset), sin(phase+offset), cos(phase+offset+2.1));
}
`;

export const orbVertex = /* glsl */ `
uniform float uPhase;
uniform float uDeform;     // large lumps
uniform float uFold;       // soft creases
uniform float uNoiseScale; // lump size (higher = more, smaller lumps)
uniform float uTwist;      // swirl of the folds
uniform float uBreath;     // pulse amount

varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObj;
varying float vDisp;
varying vec3 vSphereN;
${noise}

float displacement(vec3 p){
  // Twist the sampling domain so creases curl instead of running straight.
  float a = uTwist * (p.y + 0.35*sin(uPhase));
  float c = cos(a), s = sin(a);
  vec3 q = vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z);

  float warp = snoise(q*0.75 + orbit(uPhase, 4.0, 0.55));
  float big  = snoise(q*uNoiseScale + orbit(uPhase, 0.0, 0.75));
  float mid  = snoise(q*uNoiseScale*1.6 + 7.3 + orbit(uPhase, 2.4, 0.70));

  // Layered sine folds, present only in patches that wander over the surface.
  float mask = smoothstep(-0.15, 0.75, snoise(q*0.85 + 13.1 + orbit(uPhase, 1.3, 0.85)));
  float wave = sin(dot(q, vec3(1.0, 3.5, 0.7)) + warp*1.8 + uPhase*2.0);
  wave = 1.0 - 2.0*pow(max(0.5 - 0.5*wave, 0.0), 1.6); // broad crests, tighter valleys

  return uDeform*(big + 0.15*mid) + uFold*mask*wave;
}

vec3 surface(vec3 p){
  float breath = 1.0 + uBreath*(0.7*sin(uPhase*3.0) + 0.3*sin(uPhase*2.0 + 1.0));
  return p * (1.0 + displacement(p)) * breath;
}

void main(){
  vec3 p = normalize(position);
  vec3 helper = abs(p.y) < 0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0);
  vec3 t = normalize(cross(helper, p));
  vec3 b = cross(p, t);
  const float e = 0.012;

  vec3 P  = surface(p);
  vec3 Pt = surface(normalize(p + t*e));
  vec3 Pb = surface(normalize(p + b*e));
  vec3 n  = normalize(cross(Pt - P, Pb - P));

  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  vNormalV = normalize(normalMatrix * n);
  vViewPos = mv.xyz;
  vObj = p;
  vSphereN = normalize(normalMatrix * p);
  vDisp = displacement(p);
  gl_Position = projectionMatrix * mv;
}
`;

export const orbFragment = /* glsl */ `
precision highp float;
uniform float uPhase;
uniform vec3  uC0, uC1, uC2, uC3; // gradient colours
uniform vec4  uStops;             // gradient positions
uniform float uColorCycles;       // colour swirls per loop (integer)
uniform float uColorDepth;        // strength of blue / indigo areas
uniform float uGloss;             // specular highlight strength
uniform float uFresnel;           // edge light strength
uniform float uSoftness;          // edge feathering (higher = softer)
uniform float uPixel;             // dither amount
uniform float uDetail;            // how strongly creases shape the colour (0..1)
uniform float uSwirl;             // curling colour arm, used at chat size

varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObj;
varying float vDisp;
varying vec3 vSphereN;
${noise}

// The Figma linear gradient, interpolated in sRGB as Figma does.
vec3 ramp(float t){
  vec3 c = mix(uC0, uC1, clamp((t-uStops.x)/(uStops.y-uStops.x), 0.0, 1.0));
  c = mix(c, uC2, clamp((t-uStops.y)/(uStops.z-uStops.y), 0.0, 1.0));
  c = mix(c, uC3, clamp((t-uStops.z)/(uStops.w-uStops.z), 0.0, 1.0));
  return c;
}
float lobe(vec3 n, vec3 dir, float k){ return exp(k*(dot(n, normalize(dir)) - 1.0)); }

void main(){
  vec3 n = normalize(vNormalV);
  vec3 v = normalize(-vViewPos);
  vec3 r = reflect(-v, n);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float ph = uPhase * uColorCycles;

  // "Interior": sample slightly below the surface, so colour shifts with viewing angle.
  vec3 inner = vObj - n*0.22 + r*0.12;
  float f1 = snoise(inner*1.15 + orbit(ph, 0.5, 0.65));
  float f2 = snoise(inner*1.45 + 5.7 + orbit(ph, 3.1, 0.60));
  float f3 = snoise(inner*0.90 + 11.2 + orbit(uPhase, 5.0, 0.80));
  // Broad colour follows a smoothed normal, so folds bend it without turning it into thin lines.
  vec3 sn = normalize(mix(normalize(vSphereN), n, uDetail));
  vec3 wr = normalize(reflect(-v, sn) + 0.22*vec3(f1, f2, f3));
  vec3 wn = normalize(sn + 0.22*vec3(f2, f3, f1));

  // 1. pearl base: blush through lavender
  float base = 0.14 + 0.15*f1 + 0.10*(-wn.y) + 0.05*(wn.x);
  vec3 col = ramp(clamp(base, 0.0, 0.34));
  col = mix(col, uC0, smoothstep(-0.35, 0.55, f2)*0.92);
  col = mix(col, uC0, lobe(wn, vec3(0.5*sin(uPhase) - 0.4, -0.1, 0.8), 5.0)*0.95);
  col = mix(col, uC1, smoothstep(-0.05, 0.8, f3)*0.60);

  // 2. periwinkle pools drifting around the upper left
  vec3 d1 = vec3(-0.55 + 0.25*sin(ph), 0.55 + 0.18*cos(ph), 0.62);
  float pool = lobe(wn, d1, 6.5);
  col = mix(col, ramp(0.55), clamp(pool*1.15*uColorDepth, 0.0, 0.96));
  col = mix(col, ramp(0.72), clamp(pow(pool, 3.0)*0.45*uColorDepth, 0.0, 1.0));
  vec3 d2 = vec3(0.75*cos(ph + 2.0), 0.15 + 0.4*sin(ph + 2.0), 0.5);
  col = mix(col, ramp(0.50), lobe(wn, d2, 9.0)*0.55*uColorDepth);

  // 3. deep reflected band along the underside; folds bend it into ribbons
  float y = wr.y + 0.30*wr.x*sin(uPhase + 0.8) + 0.13*sin(wr.x*3.4 + uPhase*2.0) + 0.08*f2;
  float band = gauss((y + 0.62)/(y < -0.62 ? 0.34 : 0.23)) * (1.0 - 0.65*uSwirl);
  float core = gauss((y + 0.65)/0.12) * (1.0 - 0.65*uSwirl);
  float vary = smoothstep(-0.7, 0.45, f1 + 0.4*wr.x);
  col = mix(col, ramp(0.56), clamp(band*(0.45 + 0.55*vary)*uColorDepth, 0.0, 1.0));
  col = mix(col, ramp(0.88), clamp(core*vary*0.70*uColorDepth, 0.0, 1.0));
  float band2 = gauss((wr.y - 0.05 + 0.35*f3)/0.18) * smoothstep(0.05, 0.7, f2);
  col = mix(col, ramp(0.52), band2*0.50*uColorDepth);

  // 4. shade inside the creases
  float valley = (1.0 - smoothstep(-0.20, 0.02, vDisp));
  col = mix(col, ramp(0.50), valley*0.30*uColorDepth);

  // 4b. a hooked ribbon of colour curling round the face (reads well when small)
  vec2 sp = normalize(vSphereN).xy + 0.14*vec2(f1, f2);
  float rad = length(sp);
  float arm = cos(atan(sp.y, sp.x) - rad*2.6 + ph);
  float hook = smoothstep(0.15, 1.0, arm) * smoothstep(0.08, 0.55, rad);
  col = mix(col, ramp(mix(0.40, 0.66, smoothstep(0.5, 1.0, arm))), hook*uSwirl);
  col = mix(col, ramp(0.90), pow(max(arm, 0.0), 6.0)*smoothstep(0.4, 0.95, rad)*uSwirl*0.65);

  // 5. milky light from above, and blush bounce from below
  col = mix(col, vec3(1.0), lobe(wn, vec3(0.35, 0.75, 0.55), 3.2)*0.52);
  col = mix(col, vec3(0.93, 0.94, 1.0), smoothstep(-0.80, -1.0, wr.y)*0.45);

  // 6. Fresnel: lavender body towards the edge, then a thin luminous rim
  float fr = pow(1.0 - ndv, 2.2);
  col = mix(col, mix(uC1, vec3(1.0), 0.45), clamp(fr*0.75*uFresnel, 0.0, 1.0));
  float rim = smoothstep(0.55, 0.97, 1.0 - ndv);
  vec3 rimCol = mix(vec3(1.0), uC0, 0.5 + 0.5*sin(3.0*wn.x + uPhase));
  col = mix(col, rimCol, clamp(rim*0.90*uFresnel, 0.0, 1.0));

  // 7. glossy highlights that wander slowly
  vec3 l1 = vec3(-0.35 + 0.30*sin(uPhase), 0.72, 0.58 + 0.15*cos(uPhase*2.0));
  vec3 l2 = vec3(0.72, -0.15 + 0.35*cos(uPhase), 0.45);
  float spec = lobe(r, l1, 22.0)*0.68 + lobe(r, l1, 130.0)*0.22 + lobe(r, l2, 36.0)*0.34;
  float streak = gauss((wr.y - 0.42)/0.045) * smoothstep(0.0, 0.8, f3) * 0.35;
  col = 1.0 - (1.0 - col)*(1.0 - clamp((spec + streak)*uGloss, 0.0, 1.0));

  // fine dither prevents banding in the pale gradients
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453) - 0.5)*uPixel;

  float alpha = smoothstep(0.0, uSoftness, ndv);
  alpha *= mix(1.0, 0.94, smoothstep(0.35, 1.0, ndv)*(1.0 - pool)); // faintly translucent heart
  gl_FragColor = vec4(clamp(col, 0.0, 1.0)*alpha, alpha);          // premultiplied
}
`;

export const glowVertex = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = position.xy; gl_Position = vec4(position.xy, 0.999, 1.0); }
`;

export const glowFragment = /* glsl */ `
precision highp float;
float gauss(float x){ return exp(-x*x); }
uniform float uPhase, uGlow, uRadius, uPixel;
uniform vec3 uC0, uC1, uC2;
varying vec2 vUv;
void main(){
  float d = length(vUv);
  float ang = atan(vUv.y, vUv.x);
  vec3 c = mix(uC1, uC2, 0.35 + 0.35*sin(ang + uPhase));
  c = mix(c, uC0, 0.30 + 0.30*sin(ang*2.0 - uPhase*2.0));
  float halo = gauss(max(d - uRadius*0.72, 0.0)/0.21);
  halo *= 1.0 - smoothstep(0.80, 0.99, d);       // fully clear before the canvas edge
  float a = halo * uGlow * (1.0 + 0.10*sin(uPhase*3.0));
  a = clamp(a + (fract(sin(dot(gl_FragCoord.xy, vec2(39.35, 11.13)))*43758.5453) - 0.5)*uPixel*step(0.001, a), 0.0, 1.0);
  gl_FragColor = vec4(c*a, a);
}
`;
