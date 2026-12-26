/* The photo of a real terminal, with the live page placed on its glass.
   Used in the amber look on anything wider than a phone; phones and the white look keep the drawn case.
   The photo was taken at a slight angle, so the screen is mapped onto the glass's four corners
   with a perspective transform rather than a plain rectangle. */
(function(){
  var root=document.documentElement,
      IMG={w:2000,h:1500},
      // the glass, measured on the 2000px photo: top-left, top-right, bottom-right, bottom-left
      Q=[[621,295],[1224,264],[1216,650],[649,691]],
      // the part of the photo that must always be in view: the monitor and its name plate
      M={x:515,y:117,w:795,h:695},
      // the screen's own size before it is fitted to the glass
      W=640, H=420,
      photo, screen, desk, home;

  function wanted(){ return root.dataset.theme==='dark'&&innerWidth>=600&&innerHeight>=460; }

  // the transform that takes a W x H box onto the four corners (a homography, as CSS matrix3d)
  function matrix(p){
    var x0=p[0][0],y0=p[0][1],x1=p[1][0],y1=p[1][1],x2=p[2][0],y2=p[2][1],x3=p[3][0],y3=p[3][1],
        dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2,sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,
        den=dx1*dy2-dx2*dy1, g=(sx*dy2-dx2*sy)/den, h=(dx1*sy-sx*dy1)/den,
        a=x1-x0+g*x1, b=x3-x0+h*x3, d=y1-y0+g*y1, e=y3-y0+h*y3;
    return 'matrix3d('+[a/W,d/W,0,g/W, b/H,e/H,0,h/H, 0,0,1,0, x0,y0,0,1].join(',')+')';
  }

  function layout(){
    var on=wanted();
    if(on)root.dataset.frame='photo'; else delete root.dataset.frame;
    // the note lives on the photo, outside the glass, when the photo is showing
    if(desk){ var target=on?document.body:home; if(desk.parentNode!==target)target.appendChild(desk); }
    if(!on){ screen.style.transform=''; return; }
    var vw=innerWidth, vh=innerHeight,
        s=Math.max(Math.min(vw*.9/M.w, vh*.92/M.h), vw/IMG.w, vh/IMG.h);   // the monitor fills most of the window
    if(M.w*s>vw*.96||M.h*s>vh*.96)s=Math.min(vw*.96/M.w, vh*.96/M.h);      // but is never cropped
    var ox=vw/2-(M.x+M.w/2)*s, oy=vh/2-(M.y+M.h/2)*s;
    // keep the photo's edges off screen where it is big enough to
    if(IMG.w*s>=vw)ox=Math.min(0,Math.max(vw-IMG.w*s,ox));
    if(IMG.h*s>=vh)oy=Math.min(0,Math.max(vh-IMG.h*s,oy));
    photo.style.cssText='width:'+IMG.w*s+'px;height:'+IMG.h*s+'px;left:'+ox+'px;top:'+oy+'px';
    screen.style.transform=matrix(Q.map(function(c){ return [ox+c[0]*s, oy+c[1]*s]; }));
    // the note is stuck on the case, at the top right corner of the bezel
    // and grows with the photo, so it stays the same size against the monitor
    if(desk)desk.style.cssText='left:'+(ox+1238*s)+'px;top:'+(oy+218*s)+'px;transform:scale('+Math.max(.85,Math.min(1.6,s/1.06))+');transform-origin:0 0';
  }

  function init(){
    screen=document.getElementById('screen'); desk=document.querySelector('.desk'); home=desk&&desk.parentNode;
    var wrap=document.createElement('div'); wrap.className='photo'; wrap.setAttribute('aria-hidden','true');
    photo=new Image(); photo.src=(document.querySelector('meta[name=monitor-src]')||{}).content||'assets/home/vt220.jpg'; photo.alt='';
    var credit=document.createElement('a'); credit.className='credit'; credit.target='_blank'; credit.rel='noopener';
    credit.href='https://commons.wikimedia.org/wiki/File:DEC-VT220-0a.jpg'; credit.textContent='Photo: Adamantios, CC BY-SA 3.0';
    wrap.appendChild(photo); document.body.insertBefore(wrap,document.body.firstChild); document.body.appendChild(credit);
    layout();
    addEventListener('resize',layout);
    new MutationObserver(layout).observe(root,{attributes:true,attributeFilter:['data-theme']});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init); else init();
})();
