import {sb} from "./supabase-client.js";
import {MESES, S} from "./estado.js";
import {$, esc, brl, mesCorrente} from "./util.js";
import {grafico, limparGraficos, brlCurto, COR} from "./painel/graficos.js";

let ultimaProj=null;   // linhas da última projeção, para o gráfico desenhado depois do HTML

/* ---------------- projeção de saldo (3, 6 e 12 meses) ----------------
   Por mês futuro: entradas recorrentes − comprometido (parcelas + fixos já lançados)
   − média dos gastos à vista dos 3 meses fechados anteriores. Parte da sobra do mês atual. */
const addMes=(c,n)=>{const d=new Date(+c.slice(0,4),+c.slice(5,7)-1+n,1);
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-01";};
/* Bruto ou líquido conforme o seletor da aba Mês (padrão: líquido, sem a parte dos outros) */
const norm=m=>{const g=+(S.liquido?m.gastos_liquido:m.gastos_bruto), e=+(S.liquido?m.entradas_fixas:m.entradas_total);
  return {...m,g,e,s:S.liquido?e-g:+m.saldo};};
async function comprometido(cp){
  if(!S.liquido) return cp.data||[];
  const {data,error}=await sb.from("v_lancamento").select("competencia,origem,valor_liquido")
    .in("origem",["parcelado","fixo"]).gt("competencia",mesCorrente())
    .or("conta_especie.is.null,conta_especie.not.in.(debito,dinheiro)").limit(5000);
  if(error) return cp.data||[];
  const por={};
  data.forEach(x=>{const m=por[x.competencia]=por[x.competencia]||{competencia:x.competencia,parcelas:0,fixos:0,total:0};
    const v=+x.valor_liquido||0; if(x.origem==="fixo") m.fixos+=v; else m.parcelas+=v; m.total+=v;});
  return Object.values(por).filter(m=>Math.abs(m.total)>0.004).sort((a,b)=>a.competencia<b.competencia?-1:1).slice(0,24);
}
/* projeção pronta para outras telas (alerta de saldo no Início) */
export async function projecaoSaldo(){
  const cp=await sb.from("v_comprometido").select("*").order("competencia").limit(24);
  return calcProjecao(await comprometido(cp));
}
async function projecaoHTML(cps){
  const p=await calcProjecao(cps);
  if(!p) return "";
  const {linhas,renda,variavel}=p; ultimaProj=linhas;
  const k=n=>{const v=linhas[n-1].acc;
    return '<div class="kpi"><small>Em '+n+' meses · '+MESES[+linhas[n-1].c.slice(5,7)-1].slice(0,3)+'</small>'+
      '<b class="'+(v<0?"er":"ok")+'">'+brl(v)+'</b></div>';};
  const maxAbs=Math.max(1,...linhas.map(l=>Math.abs(l.acc)));
  return '<h2>Projeção de saldo</h2><div class="mu" style="font-size:.76rem;margin:-4px 0 8px">'+
    (S.liquido?'Só a sua parte (sem rateios, como empréstimos para terceiros). ':'')+'Sobra acumulada a partir de hoje: entradas recorrentes ('+brl(renda)+'/mês) menos parcelas e fixos já '+
    'lançados e a média de gastos à vista dos últimos meses ('+brl(variavel)+'/mês).</div>'+
    '<div class="kpis proj" style="margin-top:0">'+k(3)+k(6)+k(12)+'</div>'+
    '<div class="card graf-card"><div id="projGraf" style="height:200px"></div>'+
    '<p class="mu nota">Barras: sobra de cada mês (escala própria). Linha: saldo acumulado projetado.</p></div>'+
    '<details class="lista" style="margin-top:10px"><summary style="padding:13px 14px;cursor:pointer;list-style:none">'+
    'Mês a mês <span class="mu">▸</span></summary><div style="padding:4px 14px 10px"><table>'+
    '<tr><th>Mês</th><th>Comprometido</th><th>Sobra</th><th>Acumulado</th></tr>'+
    linhas.map(l=>'<tr><td>'+MESES[+l.c.slice(5,7)-1].slice(0,3)+"/"+l.c.slice(2,4)+'</td><td>'+brl(l.fixo)+
      '</td><td class="'+(l.liq<0?"er":"")+'">'+brl(l.liq)+'</td><td><b class="'+(l.acc<0?"er":"ok")+'">'+
      brl(l.acc)+'</b><span class="projbar"><i style="width:'+(Math.abs(l.acc)/maxAbs*100).toFixed(0)+
      '%;background:'+(l.acc<0?"var(--er)":"var(--ok)")+'"></i></span></td></tr>').join("")+
    '</table></div></details>';
}
async function calcProjecao(cps){
  const mc=mesCorrente(), ini=addMes(mc,-3);
  const [ra,en,av]=await Promise.all([
    sb.from("v_resumo_mes").select("*").eq("competencia",mc).maybeSingle(),
    sb.from("entrada").select("valor").eq("competencia",mc).eq("recorrente",true),
    sb.from("v_lancamento").select("valor,valor_liquido,competencia").eq("origem","avista")
      .or("conta_especie.is.null,conta_especie.not.in.(debito,dinheiro)")
      .gte("competencia",ini).lt("competencia",mc).limit(2000)]);
  if(ra.error||en.error||av.error) return null;
  const renda=(en.data||[]).reduce((s,x)=>s+ +x.valor,0);
  const mesesAv=new Set((av.data||[]).map(x=>x.competencia)).size||1;
  const variavel=(av.data||[]).reduce((s,x)=>s+ +(S.liquido?x.valor_liquido:x.valor),0)/mesesAv;
  const comp={}; cps.forEach(m=>comp[m.competencia]=+m.total);
  const R=ra.data?norm(ra.data):{s:0};
  let acc=R.s;
  const linhas=[];
  for(let n=1;n<=12;n++){
    const c=addMes(mc,n), fixo=comp[c]||0, liq=renda-fixo-variavel;
    acc+=liq; linhas.push({c,fixo,liq,acc});
  }
  return {linhas,renda,variavel};
}

/* ---------------- tela: ano ---------------- */
export async function telaAno(){
  const [r,pf,cp]=await Promise.all([
    sb.from("v_resumo_mes").select("*").gte("competencia",S.ano+"-01-01")
      .lte("competencia",S.ano+"-12-01").order("competencia"),
    sb.from("v_parcelas_futuras").select("*").order("competencia").limit(200),
    sb.from("v_comprometido").select("*").order("competencia").limit(24)]);
  const ms=(r.data||[]).map(norm);
  const tot=ms.reduce((a,m)=>({e:a.e+m.e,g:a.g+m.g,s:a.s+m.s}),{e:0,g:0,s:0});

  limparGraficos(); ultimaProj=null;
  let h='<section class="card card--destaque ano-fluxo"><div class="card__topo"><h3 class="card__titulo">Fluxo de caixa em '+S.ano+
    (S.liquido?' · só a sua parte':' · bruto')+'</h3></div>'+
    '<div class="valor-linha"><span class="valor-g'+(tot.s<0?" er":"")+'">'+brl(tot.s)+'</span><span class="legenda">de saldo no ano</span></div>'+
    (ms.length?'<div id="anoGraf" style="height:220px"></div>':'<p class="mu nota">Sem dados neste ano.</p>')+
    '<div class="grafCap" id="anoGrafCap">Toque em um mês para ver os valores.</div></section>';

  const comGasto=ms.filter(m=>m.g>0);
  if(comGasto.length){
    const pior=comGasto.reduce((a,m)=>m.g>a.g?m:a);
    const porCat={};
    if(S.liquido){
      const cat=await sb.from("v_lancamento").select("categoria_nome,valor_liquido")
        .gte("competencia",S.ano+"-01-01").lte("competencia",S.ano+"-12-01")
        .or("conta_especie.is.null,conta_especie.not.in.(debito,dinheiro)").limit(10000);
      (cat.data||[]).forEach(x=>{const k=x.categoria_nome||"Sem categoria";porCat[k]=(porCat[k]||0)+ +x.valor_liquido;});
    }else{
      const cat=await sb.from("v_gastos_categoria").select("categoria,valor_bruto")
        .gte("competencia",S.ano+"-01-01").lte("competencia",S.ano+"-12-01");
      (cat.data||[]).forEach(x=>porCat[x.categoria]=(porCat[x.categoria]||0)+ +x.valor_bruto);
    }
    const top=Object.entries(porCat).sort((a,b)=>b[1]-a[1])[0];
    h+='<h2>Fechamento do ano</h2><div class="kpis" style="margin-top:0">'+
      '<div class="kpi"><small>Média mensal de gastos</small><b>'+brl(tot.g/comGasto.length)+'</b></div>'+
      '<div class="kpi"><small>Total gasto no ano</small><b>'+brl(tot.g)+'</b></div>'+
      '<div class="kpi"><small>Mês mais caro</small><b>'+MESES[+pior.competencia.slice(5,7)-1]+'</b>'+
      '<small style="margin-top:2px">'+brl(pior.g)+'</small></div>'+
      (top?'<div class="kpi"><small>Maior categoria</small><b>'+esc(top[0])+'</b>'+
      '<small style="margin-top:2px">'+brl(top[1])+'</small></div>':'')+'</div>';
  }

  h+='<h2>Mês a mês</h2><div class="lista" style="padding:4px 14px 10px"><table>'+
    "<tr><th>Mês</th><th>Entradas</th><th>Gastos</th><th>Saldo</th></tr>"+
    ms.map(m=>{const i=+m.competencia.slice(5,7)-1;
      return "<tr"+(i===S.mes?' class="at"':"")+"><td>"+MESES[i].slice(0,3)+"</td><td>"+brl(m.e)+
        "</td><td>"+brl(m.g)+'</td><td class="'+(m.s<0?"er":"ok")+'">'+brl(m.s)+"</td></tr>";
    }).join("")+"</table></div>";

  const cps=await comprometido(cp);
  h+=await projecaoHTML(cps);
  if(cps.length){
    h+='<h2>Já comprometido à frente</h2><div class="mu" style="font-size:.76rem;margin:-4px 0 8px">'+
      'Parcelas e contas fixas já lançadas nos próximos meses — antes de qualquer gasto novo'+(S.liquido?' (só a sua parte)':'')+'.</div>'+
      '<div class="lista" style="padding:4px 14px 10px"><table>'+
      '<tr><th>Mês</th><th>Parcelas</th><th>Fixos</th><th>Total</th></tr>'+
      cps.map(m=>'<tr><td>'+MESES[+m.competencia.slice(5,7)-1].slice(0,3)+"/"+m.competencia.slice(2,4)+
        '</td><td>'+brl(m.parcelas)+'</td><td>'+brl(m.fixos)+'</td><td><b>'+brl(m.total)+
        '</b></td></tr>').join("")+'</table></div>';
  }

  const fut={}; (pf.data||[]).forEach(p=>{(fut[p.competencia]=fut[p.competencia]||[]).push(p);});
  const chaves=Object.keys(fut).sort();
  h+="<h2>Parcelas futuras</h2>";
  if(!chaves.length) h+='<div class="lista"><div class="vazio">Nenhuma parcela à frente.</div></div>';
  else h+=chaves.map(k=>{const its=fut[k],s=its.reduce((a,b)=>a+ +b.valor,0);
    return '<details class="lista" style="margin-bottom:8px"><summary style="padding:13px 14px;display:flex;'+
      'justify-content:space-between;cursor:pointer;list-style:none"><span>'+
      MESES[+k.slice(5,7)-1]+"/"+k.slice(2,4)+' <span class="mu">('+its.length+")</span></span><b>"+brl(s)+"</b></summary>"+
      its.map(i=>'<div class="item"><span class="dot"></span><span class="ct"><span class="nm">'+
        esc(i.descricao)+'<span class="bdg">'+i.parcela_num+"/"+i.parcelas_total+'</span></span>'+
        '<span class="mt">'+esc(i.conta||"")+'</span></span><span class="vl">'+brl(i.valor)+
        "</span></div>").join("")+"</details>";}).join("");
  h+='<div style="height:30px"></div>';
  $("#t-ano").innerHTML=h;

  /* fluxo de caixa: barras entradas × gastos, linha do saldo acumulado no ano */
  const cap=$("#anoGrafCap"), rot=ms.map(m=>MESES[+m.competencia.slice(5,7)-1].slice(0,3));
  let acc=0; const acum=ms.map(m=>+(acc+=m.s).toFixed(2));
  const eixoY={type:"value",axisLabel:{color:COR.mu,fontSize:10,formatter:brlCurto},splitLine:{lineStyle:{color:COR.bd}}};
  if(ms.length) grafico($("#anoGraf"),{
    grid:{left:8,right:8,top:30,bottom:4,containLabel:true},
    legend:{top:0,left:0,itemWidth:10,itemHeight:10,textStyle:{color:COR.mu,fontSize:11}},
    tooltip:{trigger:"axis",valueFormatter:v=>brl(v)},
    xAxis:{type:"category",data:rot,axisLine:{lineStyle:{color:COR.bd}},axisTick:{show:false},axisLabel:{color:COR.mu,fontSize:10}},
    yAxis:eixoY,
    series:[
      {name:"Entradas",type:"bar",data:ms.map(m=>+m.e.toFixed(2)),itemStyle:{color:COR.entradas,borderRadius:[4,4,0,0]},barGap:"10%",barMaxWidth:14},
      {name:"Gastos",type:"bar",data:ms.map(m=>+m.g.toFixed(2)),itemStyle:{color:COR.gastos,borderRadius:[4,4,0,0]},barMaxWidth:14},
      {name:"Saldo acumulado",type:"line",data:acum,symbolSize:5,lineStyle:{width:2,color:COR.saldo},itemStyle:{color:COR.saldo}}]
  },p=>{const m=ms[p.dataIndex]; if(!m||!cap) return;
    cap.textContent=MESES[+m.competencia.slice(5,7)-1]+": entradas "+brl(m.e)+", gastos "+brl(m.g)+", saldo "+brl(m.s)+".";});
  if(ultimaProj) grafico($("#projGraf"),{
    grid:{left:8,right:8,top:10,bottom:4,containLabel:true},
    tooltip:{trigger:"axis",valueFormatter:v=>brl(v)},
    xAxis:{type:"category",data:ultimaProj.map(l=>MESES[+l.c.slice(5,7)-1].slice(0,3)+"/"+l.c.slice(2,4)),axisLine:{lineStyle:{color:COR.bd}},axisTick:{show:false},axisLabel:{color:COR.mu,fontSize:10}},
    yAxis:[eixoY,{type:"value",show:false,splitLine:{show:false}}],   // barras numa escala própria
    series:[
      {name:"Sobra do mês",type:"bar",yAxisIndex:1,barMaxWidth:16,data:ultimaProj.map(l=>({value:+l.liq.toFixed(2),
        itemStyle:{color:l.liq<0?COR.negativo:"rgba(124,92,255,.55)",borderRadius:3}}))},
      {name:"Saldo projetado",type:"line",data:ultimaProj.map(l=>+l.acc.toFixed(2)),symbolSize:5,
        lineStyle:{width:2,color:COR.saldo},itemStyle:{color:COR.saldo}}]});
}
