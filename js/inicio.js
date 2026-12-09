/* Tela Início: visão do mês em cards (estilo "Visão Geral").
   1 coluna no celular, 2 a partir de 1024px. Os formulários continuam em mes.js. */
import {sb} from "./supabase-client.js";
import {MESES, S, preparados} from "./estado.js";
import {$, esc, brl, comp, mesCorrente, erro} from "./util.js";
import {card, selo, abas, vazio, skel} from "./ui.js";
import {sheetFatura, sheetOrcamento, sheetReceber, sheetEntrada, sheetItem} from "./mes.js";
import {projecaoSaldo} from "./ano.js";
import {evolucao} from "./guardado.js";
import {grafico, limparGraficos, COR} from "./painel/graficos.js";
import {abrir} from "./nav.js";

const FILTRO_CARTAO="conta_especie.is.null,conta_especie.not.in.(debito,dinheiro)";
const addMes=(c,n)=>{const d=new Date(+c.slice(0,4),+c.slice(5,7)-1+n,1);
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-01";};
const diasNoMes=c=>new Date(+c.slice(0,4),+c.slice(5,7),0).getDate();
const rotMes=c=>MESES[+c.slice(5,7)-1].slice(0,3)+"/"+c.slice(2,4);
const val=x=>+(S.liquido?(x.valor_liquido??x.valor):x.valor)||0;
const ini=s=>esc((String(s||"?").trim()[0]||"?").toUpperCase());

let abaCat="cat", abaRes="resumo";
let geracao=0;   // descarta renderizações atrasadas quando o mês muda no meio da carga

export async function telaInicio(){
  const g=++geracao, c=comp(), alvo=$("#t-inicio"), atual=c===mesCorrente();
  limparGraficos();
  alvo.innerHTML='<div class="grade grade-inicio">'+
    card("",skel("valor")+skel("bloco"))+card("",skel("linha",5))+card("",skel("linha",3))+card("",skel("valor")+skel("linha",2))+'</div>';

  if(!preparados.has(c) && c>=mesCorrente()){
    preparados.add(c);
    try{ await sb.rpc("preparar_mes",{p_competencia:c}); }catch(e){}
  }
  const ant=addMes(c,-1);
  const [r,ra,gc,fa,en,ar,fx,av,dd,inv,mv,pe,proj]=await Promise.all([
    sb.from("v_resumo_mes").select("*").eq("competencia",c).maybeSingle(),
    sb.from("v_resumo_mes").select("*").eq("competencia",ant).maybeSingle(),
    sb.from("v_gastos_categoria").select("*").eq("competencia",c).order("valor_bruto",{ascending:false}),
    sb.from("v_gastos_conta").select("*").eq("competencia",c).order("valor",{ascending:false}),
    sb.from("entrada").select("*").eq("competencia",c).order("descricao"),
    sb.from("v_a_receber").select("*").eq("competencia",c).order("pessoa"),
    sb.from("v_lancamento").select("*").eq("competencia",c).eq("origem","fixo").or(FILTRO_CARTAO),
    sb.from("v_lancamento").select("valor,valor_liquido").eq("competencia",c).eq("origem","avista").or(FILTRO_CARTAO).limit(2000),
    sb.from("v_lancamento").select("data_compra,valor,valor_liquido").eq("origem","avista").or(FILTRO_CARTAO)
      .gte("data_compra",addMes(c,-3)).lt("data_compra",addMes(c,1)).limit(4000),
    sb.from("v_investimento").select("id,saldo,ativo"),
    sb.from("movimento_investimento").select("investimento_id,data,tipo,valor").order("data"),
    sb.from("v_lancamento").select("id",{count:"exact",head:true}).or("categoria_id.is.null,conta_id.is.null").or(FILTRO_CARTAO),
    projecaoSaldo().catch(()=>null)
  ]);
  if(g!==geracao || S.tela!=="inicio") return;
  const falha=[r,gc,fa,en,fx].find(x=>x.error);
  if(falha) return erro(falha.error);

  const R=r.data||{gastos_bruto:0,gastos_liquido:0,entradas_total:0,entradas_fixas:0};
  const gasto=+(S.liquido?R.gastos_liquido:R.gastos_bruto)||0;
  const entrada=+(S.liquido?R.entradas_fixas:R.entradas_total)||0;
  const gastoAnt=ra.data?+(S.liquido?ra.data.gastos_liquido:ra.data.gastos_bruto):null;

  /* ---------- 1. destaque: gasto à vista até hoje × média dos 3 meses anteriores ---------- */
  const D=atual?new Date().getDate():diasNoMes(c);
  const acum={};                                    // mês -> gasto acumulado por dia
  for(let k=-3;k<=0;k++){const m=addMes(c,k); acum[m]=new Array(diasNoMes(m)+1).fill(0);}
  (dd.data||[]).forEach(x=>{const m=x.data_compra.slice(0,8)+"01"; if(acum[m]) acum[m][+x.data_compra.slice(8,10)]+=val(x);});
  Object.values(acum).forEach(a=>{for(let i=1;i<a.length;i++)a[i]+=a[i-1];});
  const anteriores=[-3,-2,-1].map(k=>acum[addMes(c,k)]).filter(a=>a[a.length-1]>0);
  const mediaDia=i=>anteriores.length?anteriores.reduce((s,a)=>s+a[Math.min(i,a.length-1)],0)/anteriores.length:0;
  const gastoAte=acum[c][D], mediaAte=mediaDia(D), dif=gastoAte-mediaAte;
  let h="";
  const destaque=!anteriores.length
    ? card("Gastos do dia a dia",vazio("&#128200;","Sem histórico para comparar","Assim que houver gastos à vista nos meses anteriores, a comparação com a média aparece aqui."),{destaque:true})
    : card("Gastos do dia a dia",
      '<div class="valor-linha"><span class="valor-g">'+brl(Math.abs(dif))+'</span>'+
      '<span class="legenda">'+(dif>0?"a mais":"a menos")+' que a média'+(atual?" até hoje":"")+'</span></div>'+
      '<div class="graf-ini" id="gDestaque" style="height:150px"></div>',
      {destaque:true,rodape:'Você gastou <b>'+brl(gastoAte)+'</b> à vista'+(atual?" até o dia "+D:" em "+MESES[S.mes])+
        '; a média dos meses anteriores é <b>'+brl(mediaAte)+'</b>.'});

  /* ---------- 2. categorias (rosca + ranking) | orçamento ---------- */
  const cats=(gc.data||[]).map(x=>({...x,v:+(S.liquido?(x.valor_liquido??x.valor_bruto):x.valor_bruto)||0,
    orc:+x.valor_esperado||0})).filter(x=>Math.abs(x.v)>0.004||x.orc>0).sort((a,b)=>b.v-a.v);
  const totCat=cats.reduce((s,x)=>s+Math.max(0,x.v),0)||1;
  const linhaCat=x=>'<button type="button" class="rank" data-orc="'+x.categoria_id+'" data-nome="'+esc(x.categoria)+'" data-lim="'+x.orc+'">'+
    '<span class="cat-ico" style="--c:'+esc(x.cor_fundo||"#7C5CFF")+'">'+ini(x.categoria)+'</span>'+
    '<span class="rank__nome">'+esc(x.categoria)+'</span><span class="rank__pct">'+Math.round(Math.max(0,x.v)/totCat*100)+'%</span>'+
    '<span class="rank__v">'+brl(x.v)+'</span></button>';
  const linhaOrc=x=>{const p=Math.round(x.v/x.orc*100), cor=p>100?"var(--er)":p>80?"var(--wr)":"var(--ok)";
    return '<button type="button" class="orc" data-orc="'+x.categoria_id+'" data-nome="'+esc(x.categoria)+'" data-lim="'+x.orc+'">'+
      '<span class="orc__l"><span>'+esc(x.categoria)+'</span><span class="mu">'+brl(x.v)+' de '+brl(x.orc)+'</span></span>'+
      '<span class="barra"><i style="width:'+Math.min(100,Math.max(2,p))+'%;background:'+cor+'"></i></span></button>';};
  const comOrc=cats.filter(x=>x.orc>0);
  const abasCat=abas("abasCat",[{v:"cat",t:"Categorias"},{v:"orc",t:"Orçamento"}],abaCat,t=>{abaCat=t;mostrarCat();});
  const corpoCat=!cats.length?vazio("&#127991;","Nenhum gasto neste mês","Os gastos aparecem aqui separados por categoria."):
    '<div data-painel="cat"><div class="rosca-wrap"><div id="gRosca" style="height:180px"></div>'+
      '<div class="rosca-centro"><small>Total</small><b>'+brl(gasto)+'</b></div></div>'+
      '<div class="ranking">'+cats.filter(x=>x.v>0).slice(0,6).map(linhaCat).join("")+'</div></div>'+
    '<div data-painel="orc">'+(comOrc.length?comOrc.map(linhaOrc).join(""):
      vazio("&#127919;","Nenhum limite definido","Toque numa categoria na aba Categorias para definir quanto pode gastar nela por mês."))+
      (comOrc.length?'<p class="mu nota">Toque numa categoria para mudar o limite.</p>':'')+'</div>';
  const cardCat=card("Gastos por categoria",corpoCat,{acao:cats.length?abasCat.html:""});

  /* ---------- 3. contas a pagar ---------- */
  const fatAbertas=(fa.data||[]).filter(f=>!f.pago && Math.abs(f.valor)>0.004);
  /* uma conta fixa lançada num cartão/forma com fatura já está somada nessa fatura:
     não entra de novo na lista, só aparece citada embaixo da fatura */
  const comFatura=new Set((fa.data||[]).filter(f=>Math.abs(f.valor)>0.004).map(f=>f.conta_id));
  const fixAbertos=(fx.data||[]).filter(x=>!x.pago && !comFatura.has(x.conta_id));
  const fixosDa=id=>(fx.data||[]).filter(x=>x.conta_id===id).map(x=>x.descricao);
  const subFatura=f=>{const n=fixosDa(f.conta_id).filter(d=>d.trim().toLowerCase()!==String(f.conta).trim().toLowerCase()); return n.length?"Fatura · inclui "+n.join(", "):"Fatura";};
  const corConta=id=>(S.cad?.todasContas||[]).find(k=>k.id===id)?.cor_fundo||"#FF9E3D";   // cor cadastrada em Ajustes
  const contas=[...fatAbertas.map(f=>({tipo:"fat",id:f.conta_id,nome:f.conta,sub:subFatura(f),v:+f.valor,cor:corConta(f.conta_id),pago:f.pago})),
                ...fixAbertos.map(x=>({tipo:"fix",id:x.id,nome:x.descricao,sub:x.conta_nome||"Conta fixa",v:+x.valor,cor:x.categoria_cor||"#4EA8FF"}))]
               .sort((a,b)=>b.v-a.v);
  const totContas=contas.reduce((s,x)=>s+x.v,0);
  const cardContas=card("Contas a pagar",!contas.length
    ? vazio("&#9989;","Tudo pago em "+MESES[S.mes],"Faturas e contas fixas deste mês já estão quitadas.")
    : '<details class="contas"><summary><span class="contas__icos">'+contas.slice(0,5).map(x=>
        '<span class="cat-ico" style="--c:'+esc(x.cor)+'">'+ini(x.nome)+'</span>').join("")+'</span>'+
        '<span class="contas__txt"><b>'+contas.length+(contas.length>1?" contas a pagar":" conta a pagar")+'</b>'+
        '<span class="mu">Total '+brl(totContas)+'</span></span><svg class="caret" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></summary>'+
        contas.map(x=>'<button type="button" class="linha-lanc" data-'+x.tipo+'="'+esc(x.id)+'">'+
          '<span class="cat-ico cat-ico--g" style="--c:'+esc(x.cor)+'">'+ini(x.nome)+'</span>'+
          '<span class="linha-lanc__txt"><span class="linha-lanc__tit">'+esc(x.nome)+'</span>'+
          '<span class="linha-lanc__sub">'+esc(x.sub)+'</span></span><span class="linha-lanc__valor">'+brl(x.v)+'</span></button>').join("")+
      '</details>',{id:"card-compromissos"});

  /* ---------- 4. resultado (resumo | entradas | divisão) ---------- */
  const sobra=entrada-gasto, pct=entrada>0?Math.min(100,gasto/entrada*100):(gasto>0?100:0);
  const corBar=pct>=100?"var(--er)":pct>=85?"var(--wr)":"var(--ok)";
  const avMes=(av.data||[]).reduce((s,x)=>s+val(x),0);
  const hoje=new Date(), dias=diasNoMes(c), restam=dias-hoje.getDate()+1;
  const proje=atual && hoje.getDate()<dias && avMes>0 ? gasto+(avMes/hoje.getDate())*(dias-hoje.getDate()) : null;
  const varGasto=gastoAnt>0?(gasto-gastoAnt)/gastoAnt:null;
  const ens=en.data||[], pessoas=ar.data||[];
  const abasRes=abas("abasRes",[{v:"resumo",t:"Resumo"},{v:"entradas",t:"Entradas"},{v:"divisao",t:"Divisão"}],abaRes,t=>{abaRes=t;mostrarRes();});
  const corpoRes=
    '<div data-painel="resumo">'+
      '<div class="valor-linha"><span class="valor-g'+(sobra<0?" er":"")+'">'+brl(Math.abs(sobra))+'</span>'+
      '<span class="legenda">'+(sobra<0?"acima das entradas":"ainda cabe em "+MESES[S.mes])+'</span></div>'+
      (atual&&sobra>0?'<p class="mu nota">'+brl(sobra/restam)+' por dia nos próximos '+restam+(restam>1?" dias":" dia")+'</p>':'')+
      '<div class="barra"><i style="width:'+pct.toFixed(1)+'%;background:'+corBar+'"></i></div>'+
      '<div class="duo-ini"><div><small>Entradas</small><b class="ok">'+brl(entrada)+'</b></div>'+
      '<div><small>Gastos</small><b>'+brl(gasto)+'</b> '+selo(varGasto,{inverter:true})+'</div></div>'+
      '<div class="res-rodape"><span class="mu">'+(varGasto==null?"Sem dados de "+rotMes(ant):(atual?"Gastos até agora vs ":"Gastos vs ")+rotMes(ant))+'</span>'+
      '<div class="seg"><button data-lq="0"'+(S.liquido?"":' class="on"')+'>Bruto</button><button data-lq="1"'+(S.liquido?' class="on"':"")+'>Líquido</button></div></div>'+
      (proje!==null?'<p class="mu nota">No ritmo de hoje, o mês deve fechar em <b style="color:var(--tx)">'+brl(proje)+'</b> de gastos.</p>':'')+
    '</div>'+
    '<div data-painel="entradas">'+ens.map(e=>'<button type="button" class="linha-lanc" data-ent="'+e.id+'">'+
        '<span class="linha-lanc__txt"><span class="linha-lanc__tit">'+esc(e.descricao)+'</span>'+
        '<span class="linha-lanc__sub">'+(e.recebido?"recebida":"a receber")+(e.recorrente?" · repete todo mês":"")+'</span></span>'+
        '<span class="linha-lanc__valor ok">'+brl(e.valor)+'</span></button>').join("")+
      '<button type="button" class="btn sm btn--ghost" id="novaEnt">+ Nova entrada</button></div>'+
    '<div data-painel="divisao">'+(pessoas.length?pessoas.map(p=>{const pend=+p.pendente||0;
        return '<button type="button" class="linha-lanc" data-pes="'+p.pessoa_id+'" data-nome="'+esc(p.pessoa)+'">'+
          '<span class="cat-ico cat-ico--g">'+ini(p.pessoa)+'</span><span class="linha-lanc__txt"><span class="linha-lanc__tit">'+esc(p.pessoa)+'</span>'+
          '<span class="linha-lanc__sub">'+(pend>0?brl(pend)+" pendente":"tudo recebido")+'</span></span>'+
          '<span class="linha-lanc__valor">'+brl(p.total)+'</span></button>';}).join("")
      :vazio("&#129309;","Nada a receber","Gastos divididos com outras pessoas aparecem aqui."))+'</div>';
  const cardRes=card("Resultado de "+MESES[S.mes],corpoRes,{acao:abasRes.html});

  /* ---------- 5. patrimônio ---------- */
  const ativos=(inv.data||[]).filter(i=>i.ativo), idsAt=new Set(ativos.map(i=>i.id));
  const totInv=ativos.reduce((s,i)=>s+ +i.saldo,0);
  const movs=(mv.data||[]).filter(m=>idsAt.has(m.investimento_id));
  const fimMes=addMes(c,1);
  const varMes=movs.filter(m=>m.data>=c&&m.data<fimMes).reduce((s,m)=>s+(m.tipo==="resgate"?-1:1)*+m.valor,0);
  const pontos=evolucao(movs);
  const cardPat=card("Patrimônio",!ativos.length
    ? vazio("&#127974;","Nenhuma aplicação","Cadastre seus investimentos para acompanhar o patrimônio.",{t:"Ir para Investimentos",id:"patIr"})
    : '<div class="valor-linha"><span class="valor-g">'+brl(totInv)+'</span>'+selo(totInv-varMes>0?varMes/(totInv-varMes):null)+'</div>'+
      '<span class="legenda">'+(varMes>=0?"+":"−")+brl(Math.abs(varMes))+' em movimentos em '+MESES[S.mes]+'</span>'+
      (pontos.length>1?'<div id="gPat" style="height:110px"></div>':''),
    {acao:ativos.length?'<button type="button" class="link-card" id="patVer">Ver tudo</button>':""});

  /* ---------- 6. alertas ---------- */
  const alertas=[];
  const neg=proj?.linhas?.find(l=>l.acc<0);
  if(neg) alertas.push(["er","&#9888;&#65039;","Saldo projetado negativo em "+MESES[+neg.c.slice(5,7)-1]+"/"+neg.c.slice(2,4),
    "Pela projeção, a sobra acumulada chega a "+brl(neg.acc)+".",["Ver projeção","ano"]]);
  cats.filter(x=>x.orc>0&&x.v>x.orc).forEach(x=>alertas.push(["wr","&#128201;","Orçamento estourado em "+x.categoria,
    brl(x.v)+" de "+brl(x.orc)+" ("+Math.round(x.v/x.orc*100)+"% do limite).",null]));
  if(pe.count) alertas.push(["","&#9999;&#65039;",pe.count+(pe.count>1?" lançamentos incompletos":" lançamento incompleto"),
    "Sem categoria ou sem forma de pagamento.",["Ver","lancamentos"]]);
  h+=alertas.map(a=>'<div class="aviso aviso--'+(a[0]||"ac")+'"><span class="aviso__ico">'+a[1]+'</span>'+
    '<span class="aviso__txt"><b>'+esc(a[2])+'</b><span>'+esc(a[3])+'</span></span>'+
    (a[4]?'<button type="button" class="link-card" data-ir="'+a[4][1]+'">'+a[4][0]+'</button>':'')+'</div>').join("");

  h+='<div class="grade grade-inicio">'+destaque+cardCat+cardContas+cardRes+cardPat+'</div><div style="height:24px"></div>';
  alvo.innerHTML=h;

  /* ---------- eventos ---------- */
  abasCat.ligar(alvo); abasRes.ligar(alvo);
  function mostrarCat(){alvo.querySelectorAll('[data-painel="cat"],[data-painel="orc"]')
    .forEach(p=>p.hidden=p.dataset.painel!==abaCat);}
  function mostrarRes(){["resumo","entradas","divisao"].forEach(k=>{const p=alvo.querySelector('[data-painel="'+k+'"]'); if(p)p.hidden=k!==abaRes;});}
  mostrarCat(); mostrarRes();
  alvo.querySelectorAll("[data-orc]").forEach(b=>b.onclick=()=>sheetOrcamento(b.dataset.orc,b.dataset.nome,+b.dataset.lim));
  alvo.querySelectorAll("[data-fat]").forEach(b=>{const f=fatAbertas.find(z=>z.conta_id===b.dataset.fat);
    b.onclick=()=>sheetFatura(f.conta_id,f.conta,+f.valor,!!f.pago);});
  alvo.querySelectorAll("[data-fix]").forEach(b=>b.onclick=()=>sheetItem(fixAbertos.find(z=>z.id===b.dataset.fix)));
  alvo.querySelectorAll("[data-ent]").forEach(b=>b.onclick=()=>sheetEntrada(ens.find(z=>z.id===b.dataset.ent)));
  alvo.querySelectorAll("[data-pes]").forEach(b=>b.onclick=()=>sheetReceber(b.dataset.pes,b.dataset.nome));
  alvo.querySelectorAll("[data-ir]").forEach(b=>b.onclick=()=>abrir(b.dataset.ir));
  alvo.querySelectorAll("[data-lq]").forEach(b=>b.onclick=()=>{S.liquido=b.dataset.lq==="1";
    try{localStorage.setItem("liquido",S.liquido?"1":"0");}catch{} telaInicio();});
  $("#novaEnt").onclick=()=>sheetEntrada(null);
  for(const id of ["#patIr","#patVer"]){const b=alvo.querySelector(id); if(b) b.onclick=()=>abrir("guardado");}

  /* ---------- gráficos ---------- */
  const eixoDias=Array.from({length:dias},(_,i)=>i+1);
  if(anteriores.length) grafico($("#gDestaque"),{
    grid:{left:4,right:4,top:8,bottom:20,containLabel:false},
    xAxis:{type:"category",data:eixoDias,boundaryGap:false,axisLine:{show:false},axisTick:{show:false},
      axisLabel:{color:COR.mu,fontSize:10,interval:i=>i===0||i===dias-1||(i+1)%7===0}},
    yAxis:{type:"value",show:false},
    tooltip:{trigger:"axis",valueFormatter:v=>v==null?"—":brl(v)},
    series:[
      {name:"Média",type:"line",data:eixoDias.map(mediaDia),symbol:"none",lineStyle:{type:"dashed",width:1.5,color:COR.mu}},
      {name:MESES[S.mes],type:"line",data:eixoDias.map(i=>i<=D?acum[c][i]:null),symbol:"none",smooth:.2,
        lineStyle:{width:2.5,color:COR.entradas},areaStyle:{color:"rgba(124,92,255,.15)"}}]});
  if(cats.length) grafico($("#gRosca"),{
    tooltip:{trigger:"item",valueFormatter:v=>brl(v)},
    series:[{type:"pie",radius:["68%","90%"],padAngle:2,itemStyle:{borderRadius:4},label:{show:false},
      data:cats.filter(x=>x.v>0).map(x=>({name:x.categoria,value:+x.v.toFixed(2),itemStyle:{color:x.cor_fundo||COR.entradas}}))}]});
  if(ativos.length&&pontos.length>1) grafico($("#gPat"),{
    grid:{left:4,right:4,top:6,bottom:4},
    xAxis:{type:"category",data:pontos.map(p=>p.rot),show:false,boundaryGap:false},
    yAxis:{type:"value",show:false,min:"dataMin"},
    tooltip:{trigger:"axis",valueFormatter:v=>brl(v)},
    series:[{type:"line",data:pontos.map(p=>+p.saldo.toFixed(2)),symbol:"none",smooth:.2,
      lineStyle:{width:2,color:COR.saldo},areaStyle:{color:"rgba(52,199,123,.12)"}}]});
}
