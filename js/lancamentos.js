/* Tela Lançamentos: linha do tempo de meses, busca + resumo, abas Extrato | Categoria | Tipo,
   lista agrupada por dia. Débito e caixa continua em debito.js, desenhado em #lancCorpo. */
import {sb} from "./supabase-client.js";
import {MESES, S, preparados} from "./estado.js";
import {$, esc, brl, comp, mesCorrente, erro, sheet, fechar} from "./util.js";
import {abas, vazio, skel, grupoPorDia} from "./ui.js";
import {linha, ligarSwipe, sheetItem, confirmarExclusao, formHTML, formEventos, sheetFatura, sheetEntrada} from "./mes.js";
import {segVisao, ligarVisao, telaDebito} from "./debito.js";
import {montarMeses} from "./nav.js";

const FILTRO_CARTAO="conta_especie.is.null,conta_especie.not.in.(debito,dinheiro)";
const addMes=(c,n)=>{const d=new Date(+c.slice(0,4),+c.slice(5,7)-1+n,1);
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-01";};
const norm=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
const TIPOS=[["avista","À vista"],["parcelado","Parcelados"],["fixo","Contas fixas"],["entrada","Entradas"]];

let aba="extrato";
let geracao=0;

export async function telaLancamentos(){
  const g=++geracao, c=comp(), alvo=$("#t-lancamentos");
  alvo.innerHTML='<div id="lancTopo"></div><div id="lancCorpo">'+
    '<div class="card" style="margin-top:var(--e4)">'+skel("linha",6)+'</div></div>';
  if(!preparados.has(c) && c>=mesCorrente()){
    preparados.add(c);
    try{ await sb.rpc("preparar_mes",{p_competencia:c}); }catch(e){}
  }
  const tl=await sb.from("v_resumo_mes").select("*").gte("competencia",addMes(c,-6)).lte("competencia",addMes(c,6));
  if(g!==geracao) return;
  $("#lancTopo").innerHTML=linhaDoTempo(c,tl.data||[])+segVisao();
  ligarTopo();
  if(S.visaoMes==="debito") return telaDebito();

  let q=sb.from("v_lancamento").select("*").or(FILTRO_CARTAO)
    .order("data_compra",{ascending:false,nullsFirst:false}).order("criado_em",{ascending:false});
  let qe=sb.from("entrada").select("*").order("descricao");
  if(S.noAno){ const a=S.ano+"-01-01", z=S.ano+"-12-01";
    q=q.gte("competencia",a).lte("competencia",z); qe=qe.gte("competencia",a).lte("competencia",z); }
  else { q=q.eq("competencia",c); qe=qe.eq("competencia",c); }
  const [l,en,fa,pe]=await Promise.all([
    q.limit(S.noAno?3000:500), qe,
    sb.from("v_gastos_conta").select("*").eq("competencia",c).order("valor",{ascending:false}),
    sb.from("v_lancamento").select("*").or("categoria_id.is.null,conta_id.is.null").or(FILTRO_CARTAO).limit(30)]);
  if(g!==geracao || S.tela!=="lancamentos") return;
  if(l.error) return erro(l.error);

  const lanc=l.data||[], ents=en.data||[], pend=pe.data||[];
  const vl=x=>+(S.liquido&&x.valor_liquido!=null?x.valor_liquido:x.valor)||0;
  const itens=[
    ...lanc.map(x=>({k:"l",x,data:x.data_compra||x.competencia,v:vl(x),tipo:x.origem,
      cat:x.categoria_nome||"Sem categoria",cor:x.categoria_cor,busca:norm([x.descricao,x.categoria_nome,x.conta_nome].join(" "))})),
    ...ents.map(e=>({k:"e",x:e,data:e.data_recebimento||e.competencia,v:-(+e.valor||0),tipo:"entrada",
      cat:"Entradas",cor:"#34C77B",busca:norm(e.descricao+" entrada")}))];
  const fats=(fa.data||[]).filter(f=>Math.abs(f.valor)>0.004);

  const abasL=abas("abasLanc",[{v:"extrato",t:"Extrato"},{v:"categoria",t:"Categoria"},{v:"tipo",t:"Tipo"}],aba,t=>{aba=t;render();});
  $("#lancCorpo").innerHTML=
    (pend.length?'<div class="aviso aviso--wr"><span class="aviso__ico">&#9999;&#65039;</span><span class="aviso__txt"><b>'+
      pend.length+(pend.length>1?" lançamentos incompletos":" lançamento incompleto")+'</b><span>Sem categoria ou sem forma de pagamento.</span></span>'+
      '<button type="button" class="link-card" id="lPend">Ver</button></div>':'')+
    '<div class="lanc-busca"><input class="inp" id="qBusca" type="search" placeholder="Buscar lançamentos…" title="Busca na descrição, categoria e forma de pagamento" value="'+esc(S.busca)+'" aria-label="Buscar lançamentos">'+
      '<button type="button" class="tg'+(S.noAno?" on":"")+'" id="qAno" aria-pressed="'+S.noAno+'">Ano todo</button></div>'+
    '<div class="lanc-resumo" id="lResumo"></div>'+
    (fats.length&&!S.noAno?'<div class="rolo lanc-fats">'+fats.map(f=>
      '<button type="button" class="pcard" data-fat="'+esc(f.conta_id)+'"><small>'+esc(f.conta)+'</small><b>'+brl(f.valor)+'</b>'+
      '<span class="tag '+(f.pago?"quit":"pend")+'">'+(f.pago?"fatura paga":"em aberto")+'</span></button>').join("")+'</div>':'')+
    '<div class="lanc-abas">'+abasL.html+'</div><div id="lLista"></div>';
  abasL.ligar($("#lancCorpo"));

  const corpo=$("#lancCorpo");
  corpo.querySelectorAll("[data-fat]").forEach(b=>{const f=fats.find(z=>z.conta_id===b.dataset.fat);
    b.onclick=()=>sheetFatura(f.conta_id,f.conta,+f.valor,!!f.pago);});
  const bp=$("#lPend"); if(bp) bp.onclick=()=>sheetPendencias(pend);
  const qb=$("#qBusca"); let t;
  qb.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{S.busca=qb.value.trim();render();},150);};
  $("#qAno").onclick=()=>{S.noAno=!S.noAno;telaLancamentos();};
  render();

  function render(){
    const termo=norm(S.busca);
    const vis=termo?itens.filter(i=>i.busca.includes(termo)):itens;
    const ent=vis.filter(i=>i.v<0).reduce((s,i)=>s-i.v,0), sai=vis.filter(i=>i.v>0).reduce((s,i)=>s+i.v,0);
    $("#lResumo").innerHTML='<span><b>'+vis.length+'</b> '+(vis.length===1?"lançamento":"lançamentos")+'</span>'+
      '<span>Entradas <b class="ok">'+brl(ent)+'</b></span><span>Saídas <b>'+brl(sai)+'</b></span>'+
      '<span>Saldo <b class="'+(ent-sai<0?"er":"ok")+'">'+brl(ent-sai)+'</b></span>';
    const box=document.createElement("div");
    if(!vis.length) box.innerHTML='<div class="card">'+(termo
      ?vazio("&#128269;","Nada encontrado","Nenhum lançamento com “"+S.busca+"”"+(S.noAno?" em "+S.ano:" neste mês")+".")
      :vazio("&#128203;","Nenhum lançamento em "+(S.noAno?S.ano:MESES[S.mes]),"Use o botão + para registrar um gasto ou uma entrada."))+'</div>';
    else box.innerHTML=grupos(vis).map(gr=>'<section class="grupo-dia"><div class="grupo-dia__topo"><span>'+esc(gr.rotulo)+
      (gr.n!=null?' <span class="mu">· '+gr.n+'</span>':'')+'</span><span class="'+(gr.total<0?"ok":"mu")+'">'+(gr.total<0?"+":"")+brl(Math.abs(gr.total))+'</span></div>'+
      '<div class="lista">'+gr.itens.map(i=>i.k==="l"?linha(i.x,false,{semData:aba==="extrato"}):linhaEntrada(i.x)).join("")+'</div></section>').join("");
    $("#lLista").replaceChildren(box);
    const acha=id=>lanc.find(x=>x.id===id);
    box.querySelectorAll("[data-id]").forEach(b=>b.onclick=()=>sheetItem(acha(b.dataset.id)));
    box.querySelectorAll("[data-ent]").forEach(b=>b.onclick=()=>sheetEntrada(ents.find(e=>e.id===b.dataset.ent)));
    ligarSwipe(box,id=>formEventos(sheet("Editar",formHTML(acha(id))),acha(id)),id=>confirmarExclusao(acha(id)));
  }
  function grupos(vis){
    const soma=a=>a.reduce((s,i)=>s+i.v,0);
    if(aba==="extrato") return grupoPorDia(vis,"data").map(gr=>({...gr,total:soma(gr.itens)}));
    const chave=aba==="tipo"?i=>i.tipo:i=>i.cat;
    const m=new Map(); vis.forEach(i=>{const k=chave(i); if(!m.has(k))m.set(k,[]); m.get(k).push(i);});
    let gs=[...m].map(([k,its])=>({rotulo:aba==="tipo"?(TIPOS.find(t=>t[0]===k)?.[1]||k):k,itens:its,n:its.length,total:soma(its)}));
    if(aba==="tipo") gs.sort((a,b)=>TIPOS.findIndex(t=>t[1]===a.rotulo)-TIPOS.findIndex(t=>t[1]===b.rotulo));
    else gs.sort((a,b)=>b.total-a.total);
    return gs;
  }
}

function linhaEntrada(e){
  return '<button type="button" class="item item-ent" data-ent="'+e.id+'"><span class="cat-ico cat-ico--g" style="--c:#34C77B" aria-hidden="true">+</span>'+
    '<span class="ct"><span class="nm">'+esc(e.descricao)+'</span><span class="mt">'+(e.recebido?"recebida":"a receber")+
    (e.recorrente?" · repete todo mês":"")+'</span></span><span class="vl ok">+'+brl(e.valor)+'</span></button>';
}

/* faixa rolável: 6 meses antes e 6 depois, com o saldo de cada mês; futuros tracejados */
function linhaDoTempo(c,resumos){
  const mc=mesCorrente(), por={}; resumos.forEach(r=>por[r.competencia]=r);
  const saldo=r=>r?(S.liquido?+r.entradas_fixas-+r.gastos_liquido:+r.saldo):null;
  let h='<div class="tempo" id="tempo" role="tablist" aria-label="Meses">';
  for(let n=-6;n<=6;n++){
    const m=addMes(c,n), s=saldo(por[m]), fut=m>mc;
    h+='<button type="button" role="tab" class="tempo__mes'+(m===c?" on":"")+(fut?" fut":"")+'" data-comp="'+m+'" aria-selected="'+(m===c)+'">'+
      '<span class="tempo__rot">'+MESES[+m.slice(5,7)-1].slice(0,3)+(m.slice(0,4)!==mc.slice(0,4)?" "+m.slice(2,4):"")+'</span>'+
      '<span class="tempo__v '+(s==null?"mu":s<0?"er":"ok")+'">'+(s==null?"—":(s<0?"−":"")+brlCurto(Math.abs(s)))+'</span></button>';
  }
  return h+'</div>';
}
const brlCurto=v=>localStorage.getItem("ocultarValores")==="1"?brl(v):v>=1e3?"R$ "+(v/1e3).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mil":brl(v);

function ligarTopo(){
  const t=$("#tempo");
  t.querySelectorAll("[data-comp]").forEach(b=>b.onclick=()=>{
    S.ano=+b.dataset.comp.slice(0,4); S.mes=+b.dataset.comp.slice(5,7)-1; S.noAno=false;
    montarMeses(); telaLancamentos();});
  const sel=t.querySelector(".on"); if(sel) t.scrollLeft=sel.offsetLeft-t.clientWidth/2+sel.offsetWidth/2;
  ligarVisao($("#lancTopo"));
}

function sheetPendencias(pend){
  const bg=sheet("Lançamentos incompletos",'<p class="mu nota" style="margin:-6px 0 12px">Toque num item para completar a categoria ou a forma de pagamento.</p>'+
    '<div class="lista">'+pend.map(x=>'<button type="button" class="item" data-p="'+x.id+'"><span class="dot" style="background:var(--wr)"></span>'+
    '<span class="ct"><span class="nm">'+esc(x.descricao)+'</span><span class="mt">'+
    esc([MESES[+x.competencia.slice(5,7)-1].slice(0,3)+"/"+x.competencia.slice(2,4),
      x.categoria_nome?null:"sem categoria",x.conta_nome?null:"sem forma de pagamento"].filter(Boolean).join(" · "))+
    '</span></span><span class="vl">'+brl(x.valor)+'</span></button>').join("")+'</div>');
  bg.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{fechar();sheetItem(pend.find(x=>x.id===b.dataset.p));});
}
