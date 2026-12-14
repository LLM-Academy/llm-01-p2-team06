(function(){
  var deck=document.querySelector('.deck'), S=[].slice.call(deck.querySelectorAll(':scope>section.s'));
  var Q=location.search, STILL=/still/.test(Q), reduce=STILL||matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SL=/slow/.test(Q)?10:1;
  if(STILL){S.forEach(function(x){x.classList.add('still');});document.querySelector('.help').remove();var fb=document.querySelector('.fs');if(fb)fb.remove();}
  function fit(){var k=Math.min(innerWidth/1920,innerHeight/1080);deck.style.transform='scale('+k+') translate(-50%,-50%)';}
  addEventListener('resize',fit);fit();

  // 전광판 숫자: 글자판으로 나누기
  deck.querySelectorAll('.flap').forEach(function(el){
    var t=el.textContent;
    el.innerHTML=t.split('').map(function(c){
      if(c===' ')return ' ';
      var cls=/\d/.test(c)?'tile':(c==='.'||c===','?'tile dot':'tile u');return '<span class="'+cls+'">'+c+'</span>';}).join('');
  });
  // 제목 줄 나누기, 들어오는 차례 정하기
  S.forEach(function(sec){
    sec.querySelectorAll('.title,.hero,.name').forEach(function(t){
      t.innerHTML=t.innerHTML.split(/<br\s*\/?>/i).map(function(p,i){return '<span class="ln"><i style="--lt:'+(20+i*50)+'">'+p.trim()+'</i></span>';}).join('');
    });
    var SEL='.kicker,.big,.mid,.txt,.sm,.chips,.card,.rule,.step,.arr,.ex,.stop,.bar,table.t tr,.legend,.metric,.evo figure,.vs>*,.phone,.shot,.qbox,.ticks li,.stamp,.line2,.src,.ev';
    var got=[];
    sec.querySelectorAll(SEL).forEach(function(el){
      for(var p=el.parentElement;p&&p!==sec;p=p.parentElement){if(got.indexOf(p)>=0)return;}
      got.push(el);
    });
    var n=sec.querySelectorAll('.ln').length, base=n?80+n*50:30;
    got.forEach(function(el,i){el.style.setProperty('--d',el.classList.contains('kicker')?0:base+Math.min(i,14)*35);el.classList.add('a');});
  });
  // 글자판이 빠르게 돌다가 왼쪽부터 멈춘다
  function roll(sec,wait){
    if(reduce)return;
    sec.querySelectorAll('.flap').forEach(function(el){
      var tiles=[].slice.call(el.querySelectorAll('.tile:not(.u):not(.dot)')), fin=tiles.map(function(t){return t.textContent;});
      var row=el.closest('.a'), d=wait!=null?wait:(row?Number(row.style.getPropertyValue('--d'))||0:0)+(parseFloat(sec.style.getPropertyValue('--base'))||0), t0=null, last=0;
      tiles.forEach(function(t){t.textContent='0';});
      setTimeout(function(){requestAnimationFrame(function step(ts){t0=t0||ts;var e=ts-t0,done=true;
        if(ts-last>45){last=ts;tiles.forEach(function(t,i){ if(e<220+i*90){done=false;t.textContent=String(Math.floor(Math.random()*10));} else t.textContent=fin[i];});}
        else done=false;
        if(e<220+tiles.length*90+60||!done)requestAnimationFrame(step); else tiles.forEach(function(t,i){t.textContent=fin[i];});});},d+80);
    });
  }

  // 넘김: 가게 철문 셔터가 내려왔다가 올라간다
  //  - 부가 바뀌는 장: 빨간 간판에 부 이름, 잠깐 멈춤
  //  - 나머지: 파란 번호판에 장 번호, 짧게
  var cur=-1, hud=document.querySelector('.hud i'), run=null;
  var STRIPES=[['#D8332B',3],['#2F6CC0',8],['#E8B52A',13],['#D8332B',18],['#2F6CC0',23],['#E8B52A',28]];
  function finish(){if(run)run.end();}
  function shutter(prev,next,dir){
    var big=true;
    var DOWN=(big?330:250)*SL, HOLD=(big?320:90)*SL, UP=(big?520:430)*SL;
    var ov=document.createElement('div');ov.className='shut';
    var pn=next.dataset.part, plate='<div class="sign"><b>'+(pn==='0'?'오늘 오정':pn+'부 · '+next.dataset.pname)+'</b><small>오늘 오정</small></div>';
    ov.innerHTML='<div class="cur">'+STRIPES.map(function(x){return '<i class="stripe" style="--c:'+x[0]+';top:'+(x[1]*30+60)+'px"></i>';}).join('')+
      plate+'<div class="rail"></div></div><div class="box"></div>';
    var cu=ov.querySelector('.cur'), anims=[];
    // 내려온다: 무게가 실려 점점 빨라지다가 바닥에 '쿵'
    anims.push(cu.animate([{transform:'translateY(-100%)'},{transform:'translateY(0)'}],{duration:DOWN,easing:'cubic-bezier(.5,0,.95,.5)',fill:'forwards'}));
    anims.push(ov.animate([{translate:'0 0'},{translate:'0 '+(big?7:4)+'px',offset:.3},{translate:'0 0'}],{duration:160*SL,delay:DOWN,easing:'ease-out'}));
    anims.push(prev.animate([{filter:'brightness(1)'},{filter:'brightness(.55)'}],{duration:DOWN,easing:'ease-in',fill:'forwards'}));
    var sg=ov.querySelector('.sign,.plate');
    anims.push(sg.animate([{transform:'translateX(-50%) rotate(0deg)'},{transform:'translateX(-50%) rotate('+(big?-1.2:.8)+'deg)',offset:.4},{transform:'translateX(-50%) rotate(0deg)'}],{duration:260*SL,delay:DOWN,easing:'ease-out'}));
    // 올라간다: 천천히 들리다가 휙 감긴다. 틈으로 가게 불빛이 샌다
    anims.push(cu.animate([{transform:'translateY(0)'},{transform:'translateY(-100%)'}],{duration:UP,delay:DOWN+HOLD,easing:'cubic-bezier(.55,0,.25,1)',fill:'forwards'}));
    // 새 장은 불이 막 켜진 듯 살짝 어둡다가 밝아진다
    deck.appendChild(ov);
    var swapped=false;
    function swap(){if(swapped)return;swapped=true;prev.classList.remove('cur','on','landed');next.classList.add('cur','on','landed');
      anims.push(next.animate([{filter:'brightness(.6)'},{filter:'brightness(1)'}],{duration:UP+120*SL,delay:HOLD,easing:'ease-out',fill:'backwards'}));
      roll(next,HOLD+UP*.35);}
    var done=false, t1=setTimeout(swap,DOWN), tm=setTimeout(function(){run&&run.end();},DOWN+HOLD+UP+60);
    run={swapAt:DOWN,swap:swap,end:function(){if(done)return;done=true;clearTimeout(t1);clearTimeout(tm);swap();anims.forEach(function(a){a.cancel();});ov.remove();run=null;}};
  }
  // 같은 부 안: 배경(경매동)은 그대로 두고 글만 바뀐다. 끊기지 않게 앞 장이 사라지는 동안 새 장이 이미 올라온다.
  //  - 앞 장 글: 0.55초 동안 천천히 위로 떠오르며 흐려진다 (하늘 밝기도 함께 바뀐다)
  //  - 새 장 글: 0.06초부터 제목, 이어서 칸들이 부드럽게 차례로
  function fade(prev,next,dir){
    var anims=[], plain=!prev.querySelector(':scope>.scene');
    var bgs=[].slice.call(prev.querySelectorAll(':scope>.scene,:scope>.haze'));
    prev.style.zIndex=4;
    if(!plain){prev.style.background='transparent';bgs.forEach(function(x){x.style.visibility='hidden';});}
    next.style.setProperty('--base',(60*SL)+'ms');
    next.classList.add('cur','on');
    anims.push(prev.animate([{opacity:1,transform:'none',filter:'blur(0)'},{opacity:.35,transform:'translateY(-10px)',filter:'blur(2px)',offset:.45},{opacity:0,transform:'translateY(-26px)',filter:'blur(8px)'}],{duration:560*SL,easing:'cubic-bezier(.33,0,.2,1)',fill:'forwards'}));
    roll(next);
    var done=false, tm=setTimeout(function(){run&&run.end();},580*SL);
    run={swapAt:0,swap:function(){},end:function(){if(done)return;done=true;clearTimeout(tm);anims.forEach(function(a){a.cancel();});
      prev.style.zIndex='';prev.style.background='';bgs.forEach(function(x){x.style.visibility='';});prev.classList.remove('cur','on','landed');run=null;}};
  }
  function show(n,dir){
    n=Math.max(0,Math.min(S.length-1,n));if(n===cur)return;finish();
    var prev=S[cur],next=S[n];cur=n;hud.style.width=((n+1)/S.length*100)+'%';history.replaceState(null,'','#'+(n+1));
    next.classList.remove('on','landed');next.style.removeProperty('--base');void next.offsetWidth;
    var hz=next.querySelector(':scope>.haze');if(hz)hz.style.animationDelay=(-(performance.now()%52000)/1000)+'s';
    if(!prev||reduce){if(prev)prev.classList.remove('cur','on','landed');next.classList.add('cur','on');roll(next);return;}
    if(prev.dataset.part!==next.dataset.part)shutter(prev,next,dir); else fade(prev,next,dir);
  }
  addEventListener('keydown',function(e){
    if(['ArrowRight','PageDown',' ','Enter'].indexOf(e.key)>=0){e.preventDefault();show(cur+1,1);}
    else if(['ArrowLeft','PageUp','Backspace'].indexOf(e.key)>=0){e.preventDefault();show(cur-1,-1);}
    else if(e.key==='Home'){show(0,-1);}else if(e.key==='End'){show(S.length-1,1);}
    else if(e.key==='f'||e.key==='F'){toggleFS();}
    else if(e.key==='r'||e.key==='R'){var c=S[cur];c.classList.remove('on','landed');void c.offsetWidth;c.classList.add('on');roll(c);}
  });
  // 전체화면: 버튼(왼쪽 아래)과 F키. 공유 페이지처럼 막힌 곳에서는 안내만 띄운다
  var fsb=document.querySelector('.fs'), fsm=document.querySelector('.fsmsg'), fst=0, idle=0;
  function fsEl(){return document.fullscreenElement||document.webkitFullscreenElement;}
  function say(t){if(!fsm)return;fsm.textContent=t;fsm.classList.add('on');clearTimeout(fst);fst=setTimeout(function(){fsm.classList.remove('on');},3800);}
  function toggleFS(){
    var d=document.documentElement;
    try{
      if(fsEl()){(document.exitFullscreen||document.webkitExitFullscreen).call(document);return;}
      var r=(d.requestFullscreen||d.webkitRequestFullscreen).call(d);
      var no=function(){say('여기서는 전체화면이 막혀 있어요. 브라우저 메뉴의 전체 화면(맥 ⌃⌘F, 윈도우 F11)을 써 주세요');};
      if(r&&r.catch)r.catch(no);
      setTimeout(function(){if(!fsEl())no();},800);
    }catch(err){say('여기서는 전체화면이 막혀 있어요. 브라우저 메뉴의 전체 화면(맥 ⌃⌘F, 윈도우 F11)을 써 주세요');}
  }
  function fsLabel(){if(!fsb)return;var on=!!fsEl();fsb.querySelector('span').textContent=on?'전체화면 끝':'전체화면';fsb.setAttribute('aria-label',on?'전체화면 끝내기':'전체화면');}
  document.addEventListener('fullscreenchange',fsLabel);document.addEventListener('webkitfullscreenchange',fsLabel);
  if(fsb){
    fsb.addEventListener('click',function(e){e.stopPropagation();toggleFS();fsb.blur();});
    // 마우스를 움직이면 보이고, 2.5초 가만히 있으면 숨는다 (발표 화면을 가리지 않게)
    var wake=function(){fsb.classList.remove('idle');clearTimeout(idle);idle=setTimeout(function(){fsb.classList.add('idle');},2500);};
    addEventListener('mousemove',wake);wake();
  }
  addEventListener('click',function(e){if(e.target.closest&&e.target.closest('.fs,.fsmsg'))return;show(e.clientX>innerWidth*.3?cur+1:cur-1,e.clientX>innerWidth*.3?1:-1);});
  addEventListener('hashchange',function(){var n=(parseInt(location.hash.slice(1),10)||1)-1;if(n!==cur)show(n,n>cur?1:-1);});
  var help=document.querySelector('.help');if(help)setTimeout(function(){help.classList.add('hide');},4000);
  // 점검용: ?from=3&freeze=200 → 3장에서 다음 장으로 넘기다 200ms에서 멈춤
  var fm=Q.match(/from=(\d+)&freeze=(\d+)/);
  if(fm){show(+fm[1]-1,1);S[cur].classList.add('landed');show(+fm[1],1);var t=+fm[2];
    if(run){run.end=function(){};if(t>=run.swapAt)run.swap();}
    document.getAnimations().forEach(function(a){a.pause();a.currentTime=t;});}
  else show((parseInt(location.hash.slice(1),10)||1)-1,1);
})();
