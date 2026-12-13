/* ---- 계산 (순수 함수) ---- */
var NAMES=['도','도#','레','레#','미','파','파#','솔','솔#','라','라#','시'];
var INTL=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function noteKo(m){return (Math.floor(m/12)-3)+'옥타브 '+NAMES[m%12]}
function noteIntl(m){return INTL[m%12]+(Math.floor(m/12)-1)}
/* P: {cl,ch,ll,lh} 편한 최저/최고, 한계 최저/최고 (MIDI). shift: 반음 이동량 */
function fit(P,lo,hi,shift,sus){
  var L=lo+shift,H=hi+shift,Hc=H+(sus?1:0);
  var hc=Math.max(0,Hc-P.ch),lc=Math.max(0,P.cl-L),hl=Math.max(0,H-P.lh),ll=Math.max(0,P.ll-L);
  return {v:(hc+lc===0)?'easy':(hl+ll===0)?'ok':'hard',hc:hc,lc:lc,hl:hl,ll:ll};
}
function bestKey(P,lo,hi,sus){
  var best=null,octs=[0,-12,12];
  for(var i=0;i<3;i++)for(var k=-6;k<=6;k++){
    var f=fit(P,lo,hi,k+octs[i],sus);
    var cost=(f.hl+f.ll)*100+f.hc*3+f.lc*2+Math.abs(k)*0.4+(octs[i]?1.5:0);
    if(!best||cost<best.cost-1e-9)best={k:k,o:octs[i],cost:cost,f:f,v:f.v};
  }
  return best;
}
/* 곡의 음역. 최저음을 모르면 최고음에서 15반음 아래로 추정한다(est=true). 최고음도 없으면 null */
function songRange(s){
  if(!s||s.hi==null)return null;
  return {lo:s.lo!=null?s.lo:s.hi-15,hi:s.hi,est:s.lo==null};
}
/* 내 음역을 애창곡과 부른 기록에서 계산한다.
   "부른 곡" = 최고음을 알고, 부른 키가 기록됐거나 편함/컨디션으로 표시한 곡. "무리"는 뺀다.
   편한 음역: 편함으로 표시한 곡 전체 + 표시 없는 곡들의 가운데 값
   한계 음역: 부른 곡 전체에서 가장 낮은 음 ~ 가장 높은 음
   최저음을 아는 곡이 하나도 없으면 낮은 쪽은 추정한다(lowEst=true) */
function deriveProfile(songs){
  var eL=[],eH=[],pL=[],pH=[],aL=[],aH=[];
  songs.forEach(function(s){
    if(s.hi==null||s.r==='hard')return;
    if(!(s.r==='easy'||s.r==='ok'||s.k!=null))return;
    var sh=(s.k||0)+(s.o||0),H=s.hi+sh,L=s.lo!=null?s.lo+sh:null;
    aH.push(H);if(L!=null)aL.push(L);
    if(s.r==='easy'){eH.push(H);if(L!=null)eL.push(L)}else if(s.r!=='ok'){pH.push(H);if(L!=null)pL.push(L)}
  });
  if(!eH.length&&!pH.length)return null;
  function med(a){a=a.slice().sort(function(x,y){return x-y});return a[Math.floor((a.length-1)/2)]}
  var ch=-999,cl=999;
  if(eH.length)ch=Math.max.apply(null,eH);
  if(pH.length)ch=Math.max(ch,med(pH));
  if(eL.length)cl=Math.min.apply(null,eL);
  if(pL.length)cl=Math.min(cl,med(pL));
  var lh=Math.max(Math.max.apply(null,aH),ch);
  if(cl===999){cl=ch-14;return {cl:cl,ch:ch,ll:Math.min(cl,lh-19),lh:lh,lowEst:true}}
  if(cl>ch)cl=ch;
  return {cl:cl,ch:ch,ll:Math.min(aL.length?Math.min.apply(null,aL):cl,cl),lh:lh};
}
function keyLabel(k,o){
  var s=k===0?'원키':('키 '+(k>0?'+':'')+k);
  if(o===-12)s+=' · 한 옥타브 낮춰';
  if(o===12)s+=' · 한 옥타브 높여';
  return s;
}
function normKey(t,a){return ((t||'')+'|'+(a||'')).toLowerCase().replace(/\([^)]*\)/g,'').replace(/[\s\-_.,'"!?·]/g,'')}
function encodeShare(obj){return 'AC1.'+btoa(unescape(encodeURIComponent(JSON.stringify(obj))))}
function decodeShare(str){
  try{var s=String(str).trim();if(s.indexOf('AC1.')!==0)return null;
    var o=JSON.parse(decodeURIComponent(escape(atob(s.slice(4)))));
    return (o&&Array.isArray(o.songs))?o:null}catch(e){return null}
}
function rangeOverlap(a,b){
  if(!a||!b)return null;
  var lo=Math.max(a.cl,b.cl),hi=Math.min(a.ch,b.ch),u=Math.max(a.ch,b.ch)-Math.min(a.cl,b.cl);
  return u<=0?100:Math.max(0,Math.round((hi-lo)/u*100));
}

/* 두 음역을 합쳐 넓은 쪽을 쓴다 */
function unionProfile(a,b){
  if(!a)return b||null; if(!b)return a;
  if(a.lowEst&&!b.lowEst){a={cl:b.cl,ch:a.ch,ll:b.ll,lh:a.lh}}else if(b.lowEst&&!a.lowEst){b={cl:a.cl,ch:b.ch,ll:a.ll,lh:b.lh}}
  var cl=Math.min(a.cl,b.cl),ch=Math.max(a.ch,b.ch),r={cl:cl,ch:ch,ll:Math.min(a.ll,b.ll,cl),lh:Math.max(a.lh,b.lh,ch)};
  if(a.lowEst&&b.lowEst)r.lowEst=true;
  return r;
}
/* ---- 음높이 감지 (McLeod 방식 정규화 자기상관) ---- */
function detectPitch(buf,sr,key){
  key=key||0.93;
  var n=buf.length,i,rms=0;
  for(i=0;i<n;i++)rms+=buf[i]*buf[i];
  rms=Math.sqrt(rms/n); if(rms<0.012)return null;
  var tMin=1,tAcc=Math.floor(sr/1100),tMax=Math.min(Math.floor(sr/70),n>>1),W=n-tMax;
  var nsdf=new Float32Array(tMax+1),tau;
  for(tau=tMin;tau<=tMax;tau++){
    var ac=0,m=0;
    for(i=0;i<W;i++){var x=buf[i],y=buf[i+tau];ac+=x*y;m+=x*x+y*y}
    nsdf[tau]=m>0?2*ac/m:0;
  }
  var peaks=[],maxv=0,started=false;
  for(tau=tMin+1;tau<tMax;tau++){
    if(!started){if(nsdf[tau]<0)started=true;continue}
    if(tau>=tAcc&&nsdf[tau]>0&&nsdf[tau]>nsdf[tau-1]&&nsdf[tau]>=nsdf[tau+1]){peaks.push(tau);if(nsdf[tau]>maxv)maxv=nsdf[tau]}
  }
  if(!peaks.length||maxv<0.5)return null;
  for(i=0;i<peaks.length;i++){tau=peaks[i];
    if(nsdf[tau]>=key*maxv){
      var a=nsdf[tau-1],b=nsdf[tau],c=nsdf[tau+1],d=a-2*b+c,shift=d?0.5*(a-c)/d:0;
      return {f:sr/(tau+shift),clarity:b,rms:rms};
    }}
  return null;
}
function hzToMidi(f){return 69+12*Math.log(f/440)/Math.LN2}
/* 노래하는 동안 음높이별 머문 시간을 모아 음역을 낸다 */
function RangeMeter(){this.hist={};this.cur=null;this.run=0;this.total=0}
RangeMeter.prototype.add=function(midi,dt){
  if(midi==null||!(midi>=33&&midi<=90)){this.cur=null;this.run=0;return}
  var m=Math.round(midi);
  if(m===this.cur){var before=this.run;this.run+=dt;
    if(this.run>=0.14){var add=before<0.14?this.run:dt;this.hist[m]=(this.hist[m]||0)+add;this.total+=add}}
  else{this.cur=m;this.run=dt}
};
/* 가장 많이 부른 음에서 위아래로 끊기지 않고 이어진 덩어리만 음역으로 본다.
   떨어져 있는 높은 쪽(한 옥타브 위로 잘못 잡힌 값)과 낮은 쪽(반주 베이스)은 버린다.
   낮은 쪽은 최고음에서 19반음(한 옥타브 반) 아래까지만 인정한다. */
RangeMeter.prototype.result=function(){
  var hist=this.hist,ks=Object.keys(hist).map(Number),m,i;
  function H(x){return hist[x]||0}
  if(!ks.length)return null;
  var mode=ks[0],best=-1;
  for(i=0;i<ks.length;i++){var v=H(ks[i]-1)+H(ks[i])+H(ks[i]+1);if(v>best){best=v;mode=ks[i]}}
  var top=mode,bot=mode,gap=0;
  for(m=mode+1;m<=95;m++){if(H(m)>=0.3){top=m;gap=0}else if(++gap>=4)break}
  gap=0;
  for(m=mode-1;m>=30;m--){if(H(m)>=0.3){bot=m;gap=0}else if(++gap>=4)break}
  var tot=0;for(m=bot;m<=top;m++)tot+=H(m);
  if(tot<6)return null;
  var acc=0,hi=top;
  for(m=top;m>=bot;m--){acc+=H(m);if(acc>=Math.max(0.7,tot*0.012)){hi=m;break}}
  bot=Math.max(bot,hi-19);
  var t2=0;for(m=bot;m<=hi;m++)t2+=H(m);
  acc=0;var lo=bot;
  for(m=bot;m<=hi;m++){acc+=H(m);if(acc>=t2*0.03){lo=m;break}}
  if(hi-lo<2)return null;
  return {lo:lo,hi:hi,total:t2};
};
/* ---- 녹음 파일 분석: 목소리 대역 필터 → 음높이 감지 → 음역 ---- */
function biquadCoef(type,f0,sr,Q){
  var w=2*Math.PI*f0/sr,al=Math.sin(w)/(2*Q),cs=Math.cos(w),a0=1+al,b0,b1,b2;
  if(type==='hp'){b0=(1+cs)/2;b1=-(1+cs);b2=(1+cs)/2}else{b0=(1-cs)/2;b1=1-cs;b2=(1-cs)/2}
  return {b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:-2*cs/a0,a2:(1-al)/a0};
}
function biquadRun(x,k){
  var x1=0,x2=0,y1=0,y2=0,i,v,n=x.length;
  for(i=0;i<n;i++){v=k.b0*x[i]+k.b1*x1+k.b2*x2-k.a1*y1-k.a2*y2;x2=x1;x1=x[i];y2=y1;y1=v;x[i]=v}
}
function RecAnalyzer(x,sr){
  biquadRun(x,biquadCoef('hp',300,sr,0.707));biquadRun(x,biquadCoef('lp',3400,sr,0.707));
  this.x=x;this.sr=sr;this.hop=Math.round(sr*0.05);this.win=2048;this.pos=0;this.meter=new RangeMeter();
}
/* ms 밀리초 동안만 계산하고 돌아온다. 끝났으면 true */
RecAnalyzer.prototype.step=function(ms){
  var t=Date.now(),x=this.x;
  while(this.pos+this.win<=x.length){
    var p=detectPitch(x.subarray(this.pos,this.pos+this.win),this.sr,0.97);
    this.meter.add((p&&p.clarity>=0.8)?hzToMidi(p.f):null,0.05);
    this.pos+=this.hop;
    if(ms&&Date.now()-t>ms)return false;
  }
  return true;
};
RecAnalyzer.prototype.progress=function(){return this.x.length?Math.min(1,this.pos/this.x.length):1};
RecAnalyzer.prototype.result=function(){return this.meter.result()};
if(typeof module!=='undefined')module.exports={noteKo:noteKo,noteIntl:noteIntl,fit:fit,bestKey:bestKey,deriveProfile:deriveProfile,songRange:songRange,keyLabel:keyLabel,normKey:normKey,encodeShare:encodeShare,decodeShare:decodeShare,rangeOverlap:rangeOverlap,unionProfile:unionProfile,detectPitch:detectPitch,hzToMidi:hzToMidi,RangeMeter:RangeMeter,RecAnalyzer:RecAnalyzer};

