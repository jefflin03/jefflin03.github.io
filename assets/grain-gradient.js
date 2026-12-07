/* Grainy flowing gradient. A small WebGL fragment shader that stands in for shadergradient:
   three colours are folded through domain-warped noise so the blends drift like ink in water,
   then film grain is laid over the result. Exposes the same call the page already uses:
   window.mountGrainGradient(element, {color1,color2,color3,uSpeed,soft,scale,edge,grain,reach}) -> {set(), destroy()} */
(function(){
  var VERT='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FRAG=[
  'precision highp float;',
  'uniform vec2 uRes;uniform float uT,uSoft,uGrain,uScale,uSeed,uEdge,uReach,uTight,uGlow,uProbe,uBal,uAm,uAs,uBm,uBs,uWm,uWs;uniform vec3 c1,c2,c3,uBase;',
  'vec3 m289(vec3 x){return x-floor(x*(1./289.))*289.;}vec2 m289(vec2 x){return x-floor(x*(1./289.))*289.;}',
  'vec3 perm(vec3 x){return m289(((x*34.)+1.)*x);}',
  'float sn(vec2 v){const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);',
  ' vec2 i=floor(v+dot(v,C.yy));vec2 x0=v-i+dot(i,C.xx);vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);',
  ' vec4 x12=x0.xyxy+C.xxzz;x12.xy-=i1;i=m289(i);vec3 p=perm(perm(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));',
  ' vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.);m=m*m;m=m*m;',
  ' vec3 x=2.*fract(p*C.www)-1.;vec3 h=abs(x)-.5;vec3 ox=floor(x+.5);vec3 a0=x-ox;',
  ' m*=1.79284291400159-.85373472095314*(a0*a0+h*h);vec3 g;g.x=a0.x*x0.x+h.x*x0.y;g.yz=a0.yz*x12.xz+h.yz*x12.yw;return 130.*dot(m,g);}',
  /* two soft octaves only: the shapes stay large and smooth, like light through frosted glass */
  'float f(vec2 p){return .5+.5*(.72*sn(p)+.28*sn(p*1.9+17.3));}',
  'float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}',
  'void main(){',
  ' vec2 p=(gl_FragCoord.xy-.5*uRes)/max(uRes.x,uRes.y)*uScale+uSeed;float t=uT;',
  ' vec2 q=vec2(f(p+vec2(0.,t*.9)),f(p+vec2(5.2,1.3)-t*.7));',
  ' vec2 r=vec2(f(p+1.05*q+vec2(1.7,9.2)+t*.5),f(p+1.05*q+vec2(8.3,2.8)-t*.6));',
  ' float a=f(p*.9+1.05*r);float b=f(p*.7-.9*q+vec2(3.1,7.7)+t*.4);',
  ' float lo0=mix(.38,.46,uEdge)-uReach;float mb=.5*(lo0+mix(mix(.86,.8,uEdge)-uReach,lo0+.17,uTight));',
  ' a=mix(a,.5+(a-uAm)*uAs,uBal);float w=f(p*.6+.8*r+vec2(11.,4.)-t*.3);if(uProbe>.5){gl_FragColor=vec4(a,b,w,1.);return;}',
  ' b=mix(b,mb+(b-uBm)*uBs,uBal);w=mix(w,.54+(w-uWm)*uWs,uBal);',
  ' vec3 col=mix(c1,c2,smoothstep(mix(.22,.3,uEdge),mix(.78,.7,uEdge),a));float lo=mix(.38,.46,uEdge)-uReach;float hi=mix(mix(.86,.8,uEdge)-uReach,lo+.17,uTight);col=mix(col,c3,smoothstep(lo,hi,b));',
  ' col=mix(col,uBase,uSoft*smoothstep(.18,.9,w));',
  /* optional composed light: one bloom low on the right and a haze high on the left, both nudged by the same flow */
  ' vec2 uv=gl_FragCoord.xy/uRes;vec2 asp=vec2(uRes.x/uRes.y,1.);',
  ' float gd=length((uv-vec2(.9,.08)-.14*(q-.5))*asp)+.3*(r.x-.5);float hd=length((uv-vec2(.03,.97)-.1*(r-.5))*asp)+.25*(q.y-.5);',
  ' col=mix(col,c2,uGlow*.75*(1.-smoothstep(0.,.75,hd)));col=mix(col,c3,uGlow*(1.-smoothstep(.12,.95,gd)));',
  /* film grain: per-pixel, a touch stronger in the mid-tones, tinted very slightly so it reads as film and not as static */
  ' float l=dot(col,vec3(.299,.587,.114));float g=hash(gl_FragCoord.xy+uSeed*91.)+hash(gl_FragCoord.yx*1.37+7.)-1.;',
  ' float amt=uGrain*(.55+.9*(1.-abs(l*2.-1.)));col+=g*amt*vec3(1.,.96,1.04);',
  ' gl_FragColor=vec4(clamp(col,0.,1.),1.);}'].join('\n');
  function rgb(h){ h=String(h||'#888').trim().replace('#',''); if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; var n=parseInt(h,16); return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]; }
  function cssColor(v){ var m=String(v).match(/[\d.]+/g); if(String(v).trim()[0]==='#'||!m)return rgb(v); return [m[0]/255,m[1]/255,m[2]/255]; }
  window.mountGrainGradient=function(el,opts){
    opts=opts||{};
    var bgMode=el.classList.contains('bg-gg');
    var cv=document.createElement('canvas'); cv.style.cssText='display:block;width:100%;height:100%';
    var gl=cv.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
    if(!gl)throw new Error('no webgl');
    function sh(t,s){ var o=gl.createShader(t); gl.shaderSource(o,s); gl.compileShader(o); if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o)); return o; }
    var pr=gl.createProgram(); gl.attachShader(pr,sh(gl.VERTEX_SHADER,VERT)); gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FRAG)); gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error('link'); gl.useProgram(pr);
    var buf=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    var loc=gl.getAttribLocation(pr,'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    var U={}; ['uRes','uT','uSoft','uGrain','uScale','uSeed','uEdge','uReach','uTight','uGlow','uProbe','uBal','uAm','uAs','uBm','uBs','uWm','uWs','c1','c2','c3','uBase'].forEach(function(n){U[n]=gl.getUniformLocation(pr,n);});
    el.appendChild(cv);
    /* colours ease toward their targets, so a mood change flows instead of cutting */
    var cur=[rgb(opts.color1),rgb(opts.color2),rgb(opts.color3)], tgt=cur.map(function(c){return c.slice();}), base=[1,1,1], tb=[1,1,1];
    function readBase(){ var v=getComputedStyle(document.documentElement).getPropertyValue('--bg'); if(v&&v.trim())tb=cssColor(v); }
    readBase(); base=tb.slice();
    var P={soft:bgMode?.92:0,scale:bgMode?.62:1.1,edge:bgMode?0:1,grain:bgMode?.11:.12,reach:0,tight:0,glow:0}, Pt={};
    function take(o){ ['soft','scale','edge','grain','reach','tight','glow'].forEach(function(k){ if(typeof o[k]==='number')Pt[k]=o[k]; }); }
    for(var k0 in P)Pt[k0]=P[k0]; take(opts); for(var k1 in Pt)P[k1]=Pt[k1];
    var speed=(opts.uSpeed||.12)*.22, seed=bgMode?3.7:11.3, t0=performance.now(), last=0, raf=0, dead=false, seen=true;
    function size(){ var r=el.getBoundingClientRect(), d=bgMode?1:Math.min(window.devicePixelRatio||1,2);
      var w=Math.max(2,Math.round(r.width*d)), h=Math.max(2,Math.round(r.height*d)); if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;} gl.viewport(0,0,cv.width,cv.height); }
    function frame(now){ if(dead)return; raf=requestAnimationFrame(frame);
      if(!seen||document.hidden||now-last<33)return; last=now;
      for(var i=0;i<3;i++)for(var k=0;k<3;k++)cur[i][k]+=(tgt[i][k]-cur[i][k])*.06;
      for(var j=0;j<3;j++)base[j]+=(tb[j]-base[j])*.06;
      gl.uniform2f(U.uRes,cv.width,cv.height); gl.uniform1f(U.uT,(now-t0)/1000*speed);
      for(var q in P)P[q]+=(Pt[q]-P[q])*.06;
      gl.uniform1f(U.uSoft,P.soft); gl.uniform1f(U.uGrain,P.grain); gl.uniform1f(U.uScale,P.scale); gl.uniform1f(U.uEdge,P.edge); gl.uniform1f(U.uReach,P.reach); gl.uniform1f(U.uTight,P.tight); gl.uniform1f(U.uGlow,P.glow); gl.uniform1f(U.uSeed,seed);
      gl.uniform3fv(U.c1,cur[0]); gl.uniform3fv(U.c2,cur[1]); gl.uniform3fv(U.c3,cur[2]); gl.uniform3fv(U.uBase,base);
      if(bgMode&&now-lastP>150){ lastP=now; probe(); }
      for(var bk in bal)bal[bk]+=(bt[bk]-bal[bk])*.2;
      gl.uniform2f(U.uRes,cv.width,cv.height); gl.uniform1f(U.uProbe,0);
      gl.uniform1f(U.uBal,bal.on); gl.uniform1f(U.uAm,bal.am); gl.uniform1f(U.uAs,bal.as); gl.uniform1f(U.uBm,bal.bm); gl.uniform1f(U.uBs,bal.bs); gl.uniform1f(U.uWm,bal.wm); gl.uniform1f(U.uWs,bal.ws);
      gl.drawArrays(gl.TRIANGLES,0,3); }
    /* keep the three colours in steady shares on screen: render the two blend fields at a tiny size, read them back, and
       re-centre and re-stretch each one from its own percentiles, so colour 3 covers about a third, colours 1 and 2 split the rest,
       the pale wash keeps a steady share too, and no single colour can fill the screen */
    var bal={on:0,am:.5,as:1,bm:.5,bs:1,wm:.54,ws:1}, bt={on:0,am:.5,as:1,bm:.5,bs:1,wm:.54,ws:1}, lastP=0, fb=null, tex=null, pw=0, ph=0, pb=null;
    function pct(v,q){ return v[Math.min(v.length-1,Math.floor(v.length*q))]/255; }
    function probe(){
      var w=32, h=Math.max(8,Math.round(32*cv.height/cv.width));
      if(!fb||pw!==w||ph!==h){ pw=w; ph=h; pb=new Uint8Array(w*h*4);
        if(!tex)tex=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        if(!fb)fb=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,fb); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb); gl.viewport(0,0,w,h);
      gl.uniform2f(U.uRes,w,h); gl.uniform1f(U.uProbe,1); gl.drawArrays(gl.TRIANGLES,0,3);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pb);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,cv.width,cv.height);
      var A=[],B=[],C=[]; for(var i=0;i<pb.length;i+=4){A.push(pb[i]);B.push(pb[i+1]);C.push(pb[i+2]);} [A,B,C].forEach(function(v){v.sort(function(x,y){return x-y;});});
      var SP=.42, sa=Math.max(.04,pct(A,.9)-pct(A,.1)), sb=Math.max(.04,pct(B,.9)-pct(B,.1));
      bt.on=1; bt.am=pct(A,.5); bt.as=Math.max(.7,Math.min(3,SP/sa)); bt.bm=pct(B,2/3); bt.bs=Math.max(.7,Math.min(3,SP/sb));
      var sc=Math.max(.04,pct(C,.9)-pct(C,.1)); bt.wm=pct(C,.5); bt.ws=Math.max(.7,Math.min(3,SP/sc)); }
    size(); raf=requestAnimationFrame(frame);
    var ro=window.ResizeObserver?new ResizeObserver(size):null; if(ro)ro.observe(el); window.addEventListener('resize',size);
    var io=('IntersectionObserver' in window)?new IntersectionObserver(function(es){seen=es[0].isIntersecting;}):null; if(io)io.observe(el);
    var mq=window.matchMedia('(prefers-color-scheme: dark)'); if(mq.addEventListener)mq.addEventListener('change',function(){setTimeout(readBase,50);});
    return { set:function(p){ p=p||{}; if(p.color1)tgt[0]=rgb(p.color1); if(p.color2)tgt[1]=rgb(p.color2); if(p.color3)tgt[2]=rgb(p.color3); take(p); setTimeout(readBase,30); },
             destroy:function(){ dead=true; cancelAnimationFrame(raf); if(ro)ro.disconnect(); if(io)io.disconnect(); cv.remove(); } };
  };
})();
