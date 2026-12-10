// Crayon fireworks and flowers for the terminal home page: crayon.fireworks(), crayon.flowers().
// Everything is redrawn by hand, so to speak, at 10 frames a second: each shape cycles through
// three slightly different drawings (the wobble), and a fixed paper grain is rubbed out of the wax.
window.crayon=(function(){
  var FPS=10, RED='#E23B2E', ORANGE='#F4841F', YELLOW='#F6C21C', GREEN='#3C9A48', LEAF='#6DB33F', BLUE='#2C6BDA', PURPLE='#8548C2', PINK='#EE5B9B', BROWN='#7A4A26';
  // the same box of crayons, pressed harder for black paper
  var CHALK={}; CHALK[RED]='#FF5A4A'; CHALK[ORANGE]='#FF9A3D'; CHALK[YELLOW]='#FFD84A'; CHALK[GREEN]='#58C267'; CHALK[LEAF]='#8FD654'; CHALK[BLUE]='#5C97FF'; CHALK[PURPLE]='#B27BF0'; CHALK[PINK]='#FF7DB5'; CHALK[BROWN]='#B5774A';
  var dark=false;
  var still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cv, cx, grain, W, H, D, ground, frame=0, last=0, raf=0, shells=[], plants=[];

  function rng(s){ return function(){ s=s+0x6D2B79F5|0; var t=Math.imul(s^s>>>15,1|s); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
  function clamp(v){ return v<0?0:v>1?1:v; }
  function out(v){ v=clamp(v); return 1-(1-v)*(1-v)*(1-v); }
  function pick(a){ return a[Math.random()*a.length|0]; }
  function seed(){ return Math.random()*1e9|0; }

  function setup(){
    if(!cv){ cv=document.createElement('canvas'); cv.setAttribute('aria-hidden','true'); cv.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:4;pointer-events:none'; document.body.appendChild(cv); cx=cv.getContext('2d'); addEventListener('resize',size); }
    size();
  }
  function size(){
    D=Math.min(2,devicePixelRatio||1); W=innerWidth; H=innerHeight; cv.width=W*D; cv.height=H*D;
    var f=document.querySelector('footer'); ground=f?f.getBoundingClientRect().top:H;
    // paper tooth: soft noise, thresholded into little gaps the wax skips over
    var n=192, g=document.createElement('canvas'), c, r=rng(7), v=[], i, x, y; g.width=g.height=n; c=g.getContext('2d');
    for(i=0;i<n*n;i++)v[i]=r();
    var im=c.createImageData(n,n);
    for(y=0;y<n;y++)for(x=0;x<n;x++){ var s=0; for(i=0;i<5;i++)s+=v[((y+[0,0,1,0,1][i])%n)*n+(x+[0,1,0,2,1][i])%n]; s/=5; im.data[(y*n+x)*4+3]=s>.6?235:s>.52?120:s>.46?35:0; }
    c.putImageData(im,0,0); grain=cx.createPattern(g,'repeat'); if(D<2&&grain.setTransform)grain.setTransform(new DOMMatrix().scale(.75));
    if(still)draw();
  }

  // one crayon stroke: a few shaky passes over the same path
  function line(p,color,w,r){
    cx.strokeStyle=dark&&CHALK[color]||color; cx.lineCap=cx.lineJoin='round';
    for(var k=0;k<3;k++){
      var j=w*.22+.5; cx.globalAlpha=.5+r()*.3; cx.lineWidth=w*(.55+r()*.4); cx.beginPath();
      for(var i=0;i<p.length;i++){ var x=p[i][0]+(r()-.5)*2*j, y=p[i][1]+(r()-.5)*2*j;
        if(!i)cx.moveTo(x,y); else if(i<p.length-1){ var q=p[i+1]; cx.quadraticCurveTo(x,y,(x+q[0])/2,(y+q[1])/2); } else cx.lineTo(x,y); }
      cx.stroke();
    }
    cx.globalAlpha=1;
  }
  function ray(x,y,a,r0,r1,color,w,r,drop){ var p=[], i, t, d; for(i=0;i<=3;i++){ t=i/3; d=r0+(r1-r0)*t; p.push([x+Math.cos(a)*d,y+Math.sin(a)*d+(drop||0)*t*t]); } line(p,color,w,r); }
  function blob(x,y,s,color,r){ var p=[], i, a=r()*6; for(i=0;i<9;i++){ p.push([x+Math.cos(a+i*1.9)*s*.5*(i/9+.2),y+Math.sin(a+i*1.9)*s*.5*(i/9+.2)]); } line(p,color,s*.45+1,r); }

  /* fireworks */
  function shell(s){
    var f=frame-s.at, UP=8, r=rng(s.seed+(still?0:frame%3)*977), i, a, n=s.n;
    if(f<0)return true;
    if(still)f=UP+6;
    if(f<UP){ // climbing: a short wobbly tail
      var t0=out(f/UP), t1=out((f+1.6)/UP), p=[];
      for(i=0;i<=4;i++){ var t=t0+(t1-t0)*i/4; p.push([s.x+Math.sin(t*9+s.seed)*5,ground+(s.y-ground)*t]); }
      line(p,s.c[0],6,r); return true;
    }
    var k=f-UP, R=s.R*out((k+1)/7), gap=s.R*clamp((k-4)/9), drop=s.R*.3*Math.pow(k/12,2), fix=rng(s.seed);
    if(k>14)return false;
    if(k===0)blob(s.x,s.y,s.R*.35,YELLOW,r);
    for(i=0;i<n;i++){
      a=i/n*6.283+fix()*.18; var L=R*(.78+fix()*.3), col=s.c[i%s.c.length], ex=s.x+Math.cos(a)*L, ey=s.y+Math.sin(a)*L+drop;
      if(s.kind===1){ for(var q=1;q<=3;q++){ var d=L*q/3; if(d>gap)blob(s.x+Math.cos(a+q*.12)*d,s.y+Math.sin(a+q*.12)*d+drop*q/3,6+q*2,s.c[q%s.c.length],r); } continue; }
      if(L>gap+4)ray(s.x,s.y,a,Math.max(gap,R*.16),L,col,7,r,drop);
      if(s.kind===2&&k>2){ line([[ex-5,ey],[ex+5,ey]],s.c[(i+1)%s.c.length],4.5,r); line([[ex,ey-5],[ex,ey+5]],s.c[(i+1)%s.c.length],4.5,r); }
      else if(k>9)blob(ex,ey+(k-9)*3,8,col,r);
      if(s.kind===0&&i%2===0&&k<11)ray(s.x,s.y,a+.2,Math.max(gap*.6,R*.1),L*.5,s.c[(i+1)%s.c.length],5.5,r,drop*.4);
    }
    return true;
  }

  /* flowers */
  function plant(f){
    var age=still?99:frame-f.at; if(age<0)return;
    var r=rng(f.seed+(still?0:((frame>>1)%3))*977), g=out(age/16), b=out((age-11)/9), sway=still?0:Math.sin(frame*.16+f.seed)*f.h*.018;
    var p=[], i, n=6, top; for(i=0;i<=n;i++){ var t=i/n*g; p.push([f.x+f.lean*t*t+sway*t*t,ground+4-f.h*t]); } top=p[n];
    if(f.kind===4){ for(i=-1;i<2;i++)line([[f.x+i*4,ground+4],[f.x+i*7+f.lean*.2,ground-f.h*.5*g],[f.x+i*13+f.lean*.4+sway,ground-f.h*g*(i?.75:1)]],i?LEAF:GREEN,3.5,r); return; }
    line(p,GREEN,4.5,r);
    var l=out((age-7)/8)*f.s*.95; if(l>2)for(i=-1;i<2;i+=2){ var m=p[i<0?2:3]; line([m,[m[0]+i*l*.6,m[1]-l*.55],[m[0]+i*l,m[1]-l*.5]],LEAF,6.5,r); }
    if(b<=0)return;
    var x=top[0], y=top[1], s=f.s*b, a;
    if(f.kind===0){ for(i=0;i<9;i++){ a=i/9*6.283+f.seed; ray(x,y,a,s*.35,s,f.c,s*.42,r); } blob(x,y,s*.75,f.c===YELLOW?BROWN:YELLOW,r); }
    else if(f.kind===1){ // tulip: scribbled cup with three points
      p=[]; for(i=0;i<=8;i++){ var u=i/8*2-1, e=Math.sqrt(1-u*u*.8); p.push([x+u*s*.62,i%2?y+s*.35*e:y-s*.75]); } line(p,f.c,s*.34,r);
      line([[x-s*.66,y-s*.95],[x-s*.62,y+s*.1],[x,y+s*.48],[x+s*.62,y+s*.1],[x+s*.66,y-s*.95]],f.c,4,r); line([[x-s*.3,y-s*.3],[x,y-s*1.05],[x+s*.3,y-s*.3]],f.c,4,r); }
    else if(f.kind===2){ p=[]; for(i=0;i<26;i++){ a=i*.62+f.seed; p.push([x+Math.cos(a)*s*i/26,y+Math.sin(a)*s*i/26]); } line(p,f.c,5.5,r); }
    else { for(i=0;i<5;i++){ a=i/5*6.283-1.57; blob(x+Math.cos(a)*s*.58,y+Math.sin(a)*s*.58,s*.85,f.c,r); } blob(x,y,s*.5,ORANGE,r); }
  }

  function draw(){
    dark=document.documentElement.dataset.theme==='dark';
    cx.setTransform(D,0,0,D,0,0); cx.clearRect(0,0,W,H);
    plants.forEach(plant); shells=shells.filter(shell);
    cx.setTransform(1,0,0,1,0,0); cx.globalCompositeOperation='destination-out'; cx.fillStyle=grain; cx.fillRect(0,0,cv.width,cv.height); cx.globalCompositeOperation='source-over';
  }
  function tick(t){ raf=0; if(t-last>=1000/FPS-4){ last=t; frame++; draw(); } if(shells.length||plants.length)raf=requestAnimationFrame(tick); }
  function go(){ if(still)draw(); else if(!raf)raf=requestAnimationFrame(tick); }

  function fireworks(){
    setup(); var sets=[[RED,YELLOW,ORANGE],[BLUE,PINK,PURPLE],[GREEN,YELLOW,BLUE],[PURPLE,ORANGE,PINK],[RED,BLUE,YELLOW]], n=W<700?6:9, i, base=Math.min(W,H);
    for(i=0;i<n;i++)shells.push({at:frame+1+i*5+(Math.random()*3|0),seed:seed(),x:W*(.12+.76*((i*.382+Math.random()*.12)%1)),y:ground*(.2+Math.random()*.34),R:base*(.13+Math.random()*.1),n:11+(Math.random()*5|0),c:sets[i%sets.length],kind:i%3});
    go(); if(still)setTimeout(function(){ shells=[]; draw(); },4000);
  }
  function flowers(){
    setup(); if(plants.length>W/6)plants=[]; // the bed is full: start a new one
    var n=Math.max(7,Math.round(W/62)), i, x, small=W<700?.8:1;
    for(i=0;i<n;i++){ x=(i+.15+Math.random()*.7)/n*W;
      plants.push({at:frame+1+(Math.random()*16|0),seed:seed(),x:x,h:(62+Math.random()*105)*small,lean:(Math.random()-.5)*34,s:(15+Math.random()*10)*small,c:pick([RED,PINK,PURPLE,BLUE,ORANGE,YELLOW]),kind:Math.random()*4|0});
      plants.push({at:frame+1+(Math.random()*10|0),seed:seed(),x:x+(Math.random()-.5)*W/n,h:16+Math.random()*24,lean:(Math.random()-.5)*16,s:0,c:GREEN,kind:4}); }
    plants.sort(function(a,b){ return (a.kind===4)-(b.kind===4)||b.h-a.h; }); go();
  }
  return {fireworks:fireworks,flowers:flowers,repaint:function(){ if(cv)draw(); }};
})();
