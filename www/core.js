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
function deriveProfile(songs){
  var cl=null,ch=null,ll=null,lh=null;
  songs.forEach(function(s){
    if(s.lo==null||s.hi==null||(s.r!=='easy'&&s.r!=='ok'))return;
    var sh=(s.k||0)+(s.o||0),L=s.lo+sh,H=s.hi+sh;
    if(s.r==='easy'){cl=cl==null?L:Math.min(cl,L);ch=ch==null?H:Math.max(ch,H)}
    ll=ll==null?L:Math.min(ll,L);lh=lh==null?H:Math.max(lh,H);
  });
  if(cl==null)return null;
  return {cl:cl,ch:ch,ll:Math.min(ll,cl),lh:Math.max(lh,ch)};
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
  var cl=Math.min(a.cl,b.cl),ch=Math.max(a.ch,b.ch);
  return {cl:cl,ch:ch,ll:Math.min(a.ll,b.ll,cl),lh:Math.max(a.lh,b.lh,ch)};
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
if(typeof module!=='undefined')module.exports={noteKo:noteKo,noteIntl:noteIntl,fit:fit,bestKey:bestKey,deriveProfile:deriveProfile,keyLabel:keyLabel,normKey:normKey,encodeShare:encodeShare,decodeShare:decodeShare,rangeOverlap:rangeOverlap,unionProfile:unionProfile,detectPitch:detectPitch,hzToMidi:hzToMidi,RangeMeter:RangeMeter};

