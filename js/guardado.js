import {sb} from "./supabase-client.js";
import {MESES} from "./estado.js";
import {$, esc, brl, hojeISO, num, toast, erro, sheet, fechar} from "./util.js";
import {grafico, limparGraficos, brlCurto, COR} from "./painel/graficos.js";
import {vazio} from "./ui.js";

/* cores da composição por tipo (ordem de TIPOS) */
const COR_TIPO={reserva:"#7C5CFF",caixinha:"#A78BFA",renda_fixa:"#34C77B",fii:"#FF9E3D",
  renda_variavel:"#4EA8FF",cripto:"#F5C542",previdencia:"#E879F9",outro:"#808080"};

const TIPOS=[["reserva","Reserva"],["caixinha","Caixinha (% do CDI)"],["renda_fixa","Renda fixa"],
  ["fii","FII"],["renda_variavel","Renda variável"],["cripto","Cripto"],["previdencia","Previdência"],["outro","Outro"]];
const NOME_TIPO=Object.fromEntries(TIPOS);
const SEM_TAXA=new Set(["caixinha","fii"]); // rendimento não é previsível por uma taxa fixa a.a.
const dataBR=d=>d?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"";
const mesLabel=chave=>MESES[+chave.slice(5,7)-1].slice(0,3)+"/"+chave.slice(2,4);

/* projeta o saldo à frente usando a taxa anual, convertida para mensal composta */
function projecao(saldo,taxaAA,meses){
  if(!taxaAA||saldo<=0) return null;
  const mensal=Math.pow(1+taxaAA/100,1/12)-1;
  return saldo*Math.pow(1+mensal,meses);
}

/* média dos últimos rendimentos lançados (sem assumir taxa fixa) — usada em caixinha/FII */
function mediaRendimento(movs){
  const r=(movs||[]).filter(m=>m.tipo==="rendimento").slice(-6);
  if(!r.length) return null;
  return r.reduce((s,m)=>s+Number(m.valor),0)/r.length;
}
function projecaoMedia(saldo,media,meses){
  if(media==null) return null;
  return saldo+media*meses;
}

/* ---------------- tela: investido ---------------- */
export async function telaGuardado(){
  const [r,mv]=await Promise.all([
    sb.from("v_investimento").select("*").order("ordem"),
    sb.from("movimento_investimento").select("investimento_id,data,tipo,valor").order("data")]);
  if(r.error)return erro(r.error);
  const todos=r.data||[];
  const ativos=todos.filter(i=>i.ativo), inativos=todos.filter(i=>!i.ativo);
  const tot=ativos.reduce((s,i)=>s+ +i.saldo,0);
  /* o gráfico considera só as aplicações ativas, para fechar com o total acima */
  const idsAtivos=new Set(ativos.map(i=>i.id));
  limparGraficos();
  const pontos=mv.error?[]:evolucao((mv.data||[]).filter(m=>idsAtivos.has(m.investimento_id)));
  const porTipo={}; ativos.forEach(i=>porTipo[i.tipo]=(porTipo[i.tipo]||0)+ +i.saldo);
  const comp=Object.entries(porTipo).filter(([,v])=>v>0.004).sort((a,b)=>b[1]-a[1]);

  let h='<div class="grade grade-inv">'+
    '<section class="card card--destaque"><div class="card__topo"><h3 class="card__titulo">Patrimônio investido</h3></div>'+
    '<div class="valor-linha"><span class="valor-g">'+brl(tot)+'</span><span class="legenda">em '+ativos.length+
      (ativos.length===1?" aplicação":" aplicações")+'</span></div>'+
    (mv.error?'<p class="er nota">Não foi possível carregar o histórico: '+esc(mv.error.message)+'</p>'
      :pontos.length>1?'<div id="invEvol" style="height:180px"></div>':'<p class="mu nota">Sem histórico de movimentos ainda.</p>')+
    '<div class="card__rodape">Separado do saldo do mês — não entra nas contas.</div></section>'+
    '<section class="card"><div class="card__topo"><h3 class="card__titulo">Composição</h3></div>'+
    (comp.length?'<div class="rosca-wrap"><div id="invRosca" style="height:170px"></div>'+
      '<div class="rosca-centro"><small>Tipos</small><b>'+comp.length+'</b></div></div>'+
      '<div class="ranking">'+comp.map(([t,v])=>'<div class="rank"><span class="cat-ico" style="--c:'+COR_TIPO[t]+'">'+
        esc((NOME_TIPO[t]||t)[0])+'</span><span class="rank__nome">'+esc(NOME_TIPO[t]||t)+'</span>'+
        '<span class="rank__pct">'+Math.round(v/tot*100)+'%</span><span class="rank__v">'+brl(v)+'</span></div>').join("")+'</div>'
      :vazio("&#127974;","Nenhuma aplicação ativa","Cadastre uma aplicação para ver a composição."))+
    '</section></div>';
  h+='<div class="titulo-secao"><h2>Aplicações</h2><button type="button" class="btn sm btn--primario btn--auto" id="gNova">+ Nova aplicação</button></div>';
  h+=ativos.length?'<div class="lista">'+ativos.map(cardAplicacao).join("")+'</div>':'<div class="lista"><div class="vazio">Nenhuma aplicação ainda.</div></div>';

  if(inativos.length){
    h+='<h2>Desativadas</h2><div class="lista">'+inativos.map(i=>
      '<button class="item" data-inv="'+i.id+'"><span class="dot" style="background:var(--mu)"></span>'+
      '<span class="ct"><span class="nm">'+esc(i.nome)+'</span><span class="mt">'+
      (i.desativado_em?"desativada em "+dataBR(i.desativado_em):"desativada")+'</span></span>'+
      '<span class="vl mu">'+brl(i.saldo)+'</span></button>').join("")+'</div>';
  }
  h+='<div style="height:30px"></div>';
  $("#t-guardado").innerHTML=h;
  $("#t-guardado").querySelectorAll("[data-inv]").forEach(b=>b.onclick=()=>
    sheetAplicacao(todos.find(i=>i.id===b.dataset.inv)));
  $("#gNova").onclick=sheetNovaAplicacao;

  if(pontos.length>1) grafico($("#invEvol"),{
    grid:{left:8,right:8,top:10,bottom:4,containLabel:true},
    tooltip:{trigger:"axis",valueFormatter:v=>brl(v)},
    xAxis:{type:"category",data:pontos.map(p=>p.rot),boundaryGap:false,axisLine:{lineStyle:{color:COR.bd}},
      axisTick:{show:false},axisLabel:{color:COR.mu,fontSize:10}},
    yAxis:{type:"value",axisLabel:{color:COR.mu,fontSize:10,formatter:brlCurto},splitLine:{lineStyle:{color:COR.bd}}},
    series:[{name:"Investido",type:"line",data:pontos.map(p=>+p.saldo.toFixed(2)),symbolSize:5,smooth:.2,
      lineStyle:{width:2.5,color:COR.entradas},itemStyle:{color:COR.entradas},areaStyle:{color:"rgba(124,92,255,.15)"}}]});
  if(comp.length) grafico($("#invRosca"),{
    tooltip:{trigger:"item",valueFormatter:v=>brl(v)},
    series:[{type:"pie",radius:["68%","90%"],padAngle:2,itemStyle:{borderRadius:4},label:{show:false},
      data:comp.map(([t,v])=>({name:NOME_TIPO[t]||t,value:+v.toFixed(2),itemStyle:{color:COR_TIPO[t]}}))}]});
}

/* saldo acumulado dos movimentos, sempre partindo de zero.
   Com menos de 2 meses de histórico, um ponto por dia com movimento; depois, um por mês. */
export function evolucao(movs){
  if(!movs.length) return [];
  const diario=new Set(movs.map(m=>m.data.slice(0,7))).size<2;
  const chave=d=>diario?d:d.slice(0,7);
  let acc=0; const porChave={};
  movs.forEach(m=>{
    acc+=(m.tipo==="resgate"?-1:1)*Number(m.valor);
    porChave[chave(m.data)]=acc;
  });
  const pontos=Object.keys(porChave).sort().map(k=>({k,saldo:porChave[k]}));
  /* ponto zero: véspera do primeiro movimento (diário) ou mês anterior (mensal) */
  const p=movs[0].data.split("-").map(Number);
  const ini=diario?new Date(Date.UTC(p[0],p[1]-1,p[2]-1)):new Date(Date.UTC(p[0],p[1]-2,1));
  pontos.unshift({k:chave(ini.toISOString().slice(0,10)),saldo:0});
  return pontos.map(x=>({...x,rot:diario?x.k.slice(8,10)+"/"+x.k.slice(5,7)+"/"+x.k.slice(2,4):mesLabel(x.k)}));
}

function cardAplicacao(i){
  const pct=i.objetivo_valor?Math.min(100,Math.round(i.saldo/i.objetivo_valor*100)):null;
  return '<button class="item inv-item" data-inv="'+i.id+'" style="--c:'+(COR_TIPO[i.tipo]||"#808080")+'">'+
    '<span class="cat-ico cat-ico--g" aria-hidden="true">'+esc((NOME_TIPO[i.tipo]||i.tipo||"?")[0])+'</span>'+
    '<div class="inv-item__corpo"><div style="display:flex;justify-content:space-between;gap:10px">'+
    "<div><div style=\"font-weight:600\">"+esc(i.nome)+"</div>"+
    '<div class="mu" style="font-size:.76rem">'+esc(i.instituicao||NOME_TIPO[i.tipo]||i.tipo)+
    (i.data_abertura?" · desde "+dataBR(i.data_abertura):"")+
    (i.tipo==="fii"&&i.cotas?" · "+Number(i.cotas).toLocaleString("pt-BR")+" cotas":"")+
    (!SEM_TAXA.has(i.tipo)&&i.taxa_rendimento_aa?" · "+Number(i.taxa_rendimento_aa).toFixed(2).replace(".",",")+"% a.a.":"")+"</div></div>"+
    '<div style="text-align:right"><div style="font-weight:700">'+brl(i.saldo)+"</div>"+
    (pct!==null?'<div class="mu" style="font-size:.72rem">'+pct+"% de "+brl(i.objetivo_valor)+"</div>":"")+
    "</div></div>"+(pct!==null?'<div class="barra"><i style="width:'+Math.max(2,pct)+'%"></i></div>':"")+
    "</div></button>";
}

/* ---------------- ações da aplicação ---------------- */
async function sheetAplicacao(i){
  if(!i)return;
  let p6=null,p12=null,notaProjecao="";
  if(SEM_TAXA.has(i.tipo)){
    const {data:movs}=await sb.from("movimento_investimento").select("tipo,valor,data")
      .eq("investimento_id",i.id).order("data");
    const media=mediaRendimento(movs||[]);
    if(media!=null){
      p6=projecaoMedia(i.saldo,media,6); p12=projecaoMedia(i.saldo,media,12);
      notaProjecao="Com base na média dos últimos rendimentos lançados ("+brl(media)+"/mês), sem considerar novos aportes, resgates ou variação de mercado.";
    }
  } else {
    p6=projecao(i.saldo,i.taxa_rendimento_aa,6); p12=projecao(i.saldo,i.taxa_rendimento_aa,12);
    if(p6!==null) notaProjecao="Com base em "+Number(i.taxa_rendimento_aa).toFixed(2).replace(".",",")+
      "% a.a., sem considerar novos aportes ou resgates.";
  }
  const bg=sheet(i.nome,
    '<div class="mu" style="margin:-8px 0 16px;font-size:.86rem">Saldo '+brl(i.saldo)+
      " · aportado "+brl(i.total_aportado)+" · rendeu "+brl(i.total_rendimento)+
      (i.tipo==="fii"&&i.cotas?" · "+Number(i.cotas).toLocaleString("pt-BR")+" cotas":"")+"</div>"+
    '<div class="mu" style="font-size:.78rem;margin:-10px 0 16px;line-height:1.5">'+
      (i.data_abertura?"Aberta em "+dataBR(i.data_abertura)+". ":"")+
      (i.ativo?"":"Desativada"+(i.desativado_em?" em "+dataBR(i.desativado_em):"")+". ")+
      (i.atualizado_em?"Última alteração em "+dataBR(i.atualizado_em.slice(0,10))+".":"")+'</div>'+
    (p6!==null?'<div class="kpis" style="margin:0 0 16px">'+
      '<div class="kpi"><small>Projeção em 6 meses</small><b>'+brl(p6)+'</b></div>'+
      '<div class="kpi"><small>Projeção em 12 meses</small><b>'+brl(p12)+'</b></div></div>'+
      '<div class="mu" style="font-size:.72rem;margin:-10px 0 16px">'+notaProjecao+'</div>':'')+
    (i.tipo==="fii"?'<div class="mu" style="font-size:.76rem;margin:-10px 0 16px">O valor de mercado da cota varia — '+
      'use "Ajuste" ao registrar movimento pra corrigir o saldo de tempos em tempos (pode ser negativo).</div>':'')+
    (i.ativo?'<button class="btn sec" id="aMov">Registrar movimento</button><div style="height:10px"></div>':'')+
    '<button class="btn sec" id="aEd">Editar</button>');
  const bMov=bg.querySelector("#aMov");
  if(bMov) bMov.onclick=()=>sheetMovimento(i);
  bg.querySelector("#aEd").onclick=()=>sheetEditarAplicacao(i);
}

/* ---------------- criar ---------------- */
function sheetNovaAplicacao(){
  const bg=sheet("Nova aplicação",
    '<label class="campo"><span>Nome</span><input class="inp" id="nNome" placeholder="Reserva de emergência"></label>'+
    '<label class="campo"><span>Instituição</span><input class="inp" id="nInst" placeholder="Nubank, Sicoob…"></label>'+
    '<div class="linha2"><label class="campo"><span>Tipo</span><select class="inp" id="nTipo">'+
      TIPOS.map(t=>'<option value="'+t[0]+'">'+t[1]+"</option>").join("")+"</select></label>"+
    '<label class="campo"><span>Meta (opcional)</span><input class="inp" id="nMeta" inputmode="decimal" placeholder="0,00"></label></div>'+
    '<div class="linha2"><label class="campo"><span>Data de abertura</span><input class="inp" type="date" id="nData" value="'+
      hojeISO()+'"></label>'+
    '<label class="campo" id="nTaxaBox"><span>Rendimento esperado (% a.a.)</span><input class="inp" id="nTaxa" inputmode="decimal" placeholder="0,00"></label>'+
    '<label class="campo hide" id="nCotasBox"><span>Cotas</span><input class="inp" id="nCotas" inputmode="decimal" placeholder="0"></label></div>'+
    '<div style="height:16px"></div><button class="btn" id="nOk">Criar</button>');
  function pintaTipo(){
    const t=bg.querySelector("#nTipo").value;
    bg.querySelector("#nTaxaBox").classList.toggle("hide",SEM_TAXA.has(t));
    bg.querySelector("#nCotasBox").classList.toggle("hide",t!=="fii");
  }
  bg.querySelector("#nTipo").onchange=pintaTipo; pintaTipo();
  bg.querySelector("#nOk").onclick=async()=>{
    const nome=bg.querySelector("#nNome").value.trim(); if(!nome)return toast("Informe o nome.","e");
    const meta=num(bg.querySelector("#nMeta").value);
    const taxa=num(bg.querySelector("#nTaxa").value);
    const cotas=num(bg.querySelector("#nCotas").value);
    const tipo=bg.querySelector("#nTipo").value;
    const {error}=await sb.from("investimento").insert({nome,instituicao:bg.querySelector("#nInst").value.trim()||null,
      tipo,objetivo_valor:isNaN(meta)||meta<=0?null:meta,
      data_abertura:bg.querySelector("#nData").value||hojeISO(),
      taxa_rendimento_aa:SEM_TAXA.has(tipo)||isNaN(taxa)?null:taxa,
      cotas:tipo==="fii"&&!isNaN(cotas)?cotas:null});
    if(error)return erro(error);
    fechar(); toast("Aplicação criada."); telaGuardado();};
}

/* ---------------- editar / desativar ---------------- */
function sheetEditarAplicacao(i){
  const bg=sheet("Editar aplicação",
    '<label class="campo"><span>Nome</span><input class="inp" id="eNome" value="'+esc(i.nome||"")+'"></label>'+
    '<label class="campo"><span>Instituição</span><input class="inp" id="eInst" value="'+esc(i.instituicao||"")+'"></label>'+
    '<div class="linha2"><label class="campo"><span>Tipo</span><select class="inp" id="eTipo">'+
      TIPOS.map(t=>'<option value="'+t[0]+'"'+(t[0]===i.tipo?" selected":"")+'>'+t[1]+"</option>").join("")+"</select></label>"+
    '<label class="campo"><span>Meta (opcional)</span><input class="inp" id="eMeta" inputmode="decimal" value="'+
      (i.objetivo_valor?Number(i.objetivo_valor).toFixed(2).replace(".",","):"")+'"></label></div>'+
    '<div class="linha2"><label class="campo"><span>Data de abertura</span><input class="inp" type="date" id="eData" value="'+
      (i.data_abertura||"")+'"></label>'+
    '<label class="campo" id="eTaxaBox"><span>Rendimento esperado (% a.a.)</span><input class="inp" id="eTaxa" inputmode="decimal" value="'+
      (i.taxa_rendimento_aa!=null?Number(i.taxa_rendimento_aa).toFixed(2).replace(".",","):"")+'"></label>'+
    '<label class="campo hide" id="eCotasBox"><span>Cotas</span><input class="inp" id="eCotas" inputmode="decimal" value="'+
      (i.cotas!=null?Number(i.cotas).toLocaleString("pt-BR"):"")+'"></label></div>'+
    '<label class="sw">Aplicação ativa<input type="checkbox" id="eAtivo"'+(i.ativo?" checked":"")+'></label>'+
    '<div class="mu" style="font-size:.76rem;margin:4px 0 0">Desativar some da lista principal, mas mantém o '+
    'histórico e a data em que foi desativada.</div>'+
    '<div style="height:14px"></div><button class="btn" id="eOk">Salvar</button>'+
    (!i.ativo?'<div style="height:10px"></div><button class="btn per" id="eEx">Excluir definitivamente</button>':''));
  function pintaTipo(){
    const t=bg.querySelector("#eTipo").value;
    bg.querySelector("#eTaxaBox").classList.toggle("hide",SEM_TAXA.has(t));
    bg.querySelector("#eCotasBox").classList.toggle("hide",t!=="fii");
  }
  bg.querySelector("#eTipo").onchange=pintaTipo; pintaTipo();
  bg.querySelector("#eOk").onclick=async e=>{
    const btn=e.currentTarget;
    const nome=bg.querySelector("#eNome").value.trim();
    if(!nome) return toast("Informe o nome.","e");
    const meta=num(bg.querySelector("#eMeta").value);
    const taxa=num(bg.querySelector("#eTaxa").value);
    const cotas=num(bg.querySelector("#eCotas").value);
    const ativo=bg.querySelector("#eAtivo").checked;
    const tipo=bg.querySelector("#eTipo").value;
    const dados={nome,instituicao:bg.querySelector("#eInst").value.trim()||null,
      tipo,objetivo_valor:isNaN(meta)||meta<=0?null:meta,
      data_abertura:bg.querySelector("#eData").value||null,
      taxa_rendimento_aa:SEM_TAXA.has(tipo)||isNaN(taxa)?null:taxa,
      cotas:tipo==="fii"&&!isNaN(cotas)?cotas:null,ativo};
    if(ativo!==i.ativo) dados.desativado_em=ativo?null:hojeISO();
    btn.disabled=true; btn.textContent="Salvando…";
    const {error}=await sb.from("investimento").update(dados).eq("id",i.id);
    btn.disabled=false; btn.textContent="Salvar";
    if(error) return erro(error);
    fechar(); toast("Salvo."); telaGuardado();
  };
  bg.querySelector("#eEx")?.addEventListener("click",()=>confirmarExcluirAplicacao(i));
}

function confirmarExcluirAplicacao(i){
  const bg=sheet("Excluir aplicação",
    '<p class="mu" style="margin:-6px 0 16px;line-height:1.5">Excluir <b style="color:var(--tx)">'+esc(i.nome)+
      '</b> e todo o histórico de movimentos? Essa ação não pode ser desfeita.</p>'+
    '<button class="btn per" id="xSim">Excluir definitivamente</button>'+
    '<div style="height:10px"></div><button class="btn sec" id="xNao">Cancelar</button>');
  bg.querySelector("#xNao").onclick=fechar;
  bg.querySelector("#xSim").onclick=async()=>{
    const {error}=await sb.from("investimento").delete().eq("id",i.id);
    if(error) return erro(error);
    fechar(); toast("Aplicação excluída."); telaGuardado();
  };
}

/* ---------------- movimentos ---------------- */
function sheetMovimento(i){
  if(!i)return;
  const tipos=[["aporte","Aporte"],["rendimento","Rendimento"],["resgate","Resgate"],["ajuste","Ajuste"]];
  const bg=sheet(i.nome,
    '<div class="mu" style="margin:-8px 0 16px;font-size:.86rem">Saldo '+brl(i.saldo)+
      " · aportado "+brl(i.total_aportado)+" · rendeu "+brl(i.total_rendimento)+"</div>"+
    '<div class="chips" id="mTipo" style="margin-bottom:14px">'+tipos.map((t,k)=>
      '<button class="chip'+(k===0?" on":"")+'" data-k="'+t[0]+'">'+t[1]+"</button>").join("")+"</div>"+
    '<div class="linha2"><label class="campo"><span>Valor</span>'+
      '<input class="inp" id="mValor" inputmode="decimal" placeholder="0,00"></label>'+
    '<label class="campo"><span>Data</span><input class="inp" type="date" id="mData" value="'+hojeISO()+'"></label></div>'+
    '<div style="height:16px"></div><button class="btn" id="mOk">Registrar</button>');
  let tipo="aporte";
  bg.querySelectorAll("#mTipo .chip").forEach(b=>b.onclick=()=>{tipo=b.dataset.k;
    bg.querySelectorAll("#mTipo .chip").forEach(o=>o.classList.toggle("on",o===b));});
  bg.querySelector("#mOk").onclick=async()=>{
    const v=num(bg.querySelector("#mValor").value);
    if(isNaN(v)||v===0||(tipo!=="ajuste"&&v<0))return toast("Informe um valor válido.","e");
    const {error}=await sb.from("movimento_investimento").insert({investimento_id:i.id,
      tipo,valor:v,data:bg.querySelector("#mData").value||hojeISO()});
    if(error)return erro(error);
    fechar(); toast("Movimento registrado."); telaGuardado();};
}
