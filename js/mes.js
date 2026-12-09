import {sb} from "./supabase-client.js";
import {MESES, S, preparados} from "./estado.js";
import {$, esc, brl, comp, mesCorrente, hojeISO, num, toast, erro, sheet, fechar} from "./util.js";
import {carregar} from "./nav.js";
import {segVisao, ligarVisao, telaDebito, contaEhDebito} from "./debito.js";

/* ---------------- seções recolhíveis ---------------- */
const secaoAberta=id=>S.secoes[id]!==false;
function secao(id,tituloHTML,corpoHTML){
  return '<details class="secao" data-sec="'+id+'"'+(secaoAberta(id)?" open":"")+'>'+
    '<summary class="h2">'+tituloHTML+
    '<svg class="caret" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></summary>'+
    corpoHTML+'</details>';
}
function subsecao(id,labelHTML,totalHTML,corpoHTML){
  return '<details class="subsecao" data-sec="'+id+'"'+(secaoAberta(id)?" open":"")+'>'+
    '<summary class="grupo"><span>'+labelHTML+'</span>'+
    '<span style="display:flex;align-items:center;gap:5px">'+totalHTML+
    '<svg class="car" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span></summary>'+
    corpoHTML+'</details>';
}

/* ---------------- tela: mês ---------------- */
export async function telaMes(){
  const c=comp(), alvo=$("#t-lancamentos");
  if(!preparados.has(c) && c>=mesCorrente()){
    preparados.add(c);
    try{ await sb.rpc("preparar_mes",{p_competencia:c}); }catch(e){}
  }
  if(S.visaoMes==="debito") return telaDebito();
  const limpo=!S.busca && !S.noAno;
  // débito e dinheiro ficam só na sub-aba Débito e caixa
  let q=sb.from("v_lancamento").select("*").or("conta_especie.is.null,conta_especie.not.in.(debito,dinheiro)")
       .order("data_compra",{ascending:false,nullsFirst:false}).order("criado_em",{ascending:false});
  if(S.noAno) q=q.gte("competencia",S.ano+"-01-01").lte("competencia",S.ano+"-12-01");
  else q=q.eq("competencia",c);
  if(S.busca) q=q.ilike("descricao","%"+S.busca+"%");

  const [r,l,ar,gc,fa,en,pe]=await Promise.all([
    sb.from("v_resumo_mes").select("*").eq("competencia",c).maybeSingle(),
    q.limit(300),
    sb.from("v_a_receber").select("*").eq("competencia",c).order("pessoa"),
    sb.from("v_gastos_categoria").select("*").eq("competencia",c).order("valor_bruto",{ascending:false}),
    sb.from("v_gastos_conta").select("*").eq("competencia",c).order("valor",{ascending:false}),
    sb.from("entrada").select("*").eq("competencia",c).order("descricao"),
    sb.from("v_lancamento").select("*").or("categoria_id.is.null,conta_id.is.null").limit(30)
  ]);
  if(l.error) return erro(l.error);
  const R=r.data||{gastos_bruto:0,gastos_liquido:0,entradas_total:0,entradas_fixas:0,saldo:0,a_receber:0};
  if(pe.data) pe.data=pe.data.filter(x=>!["debito","dinheiro"].includes(x.conta_especie));
  const lanc=l.data||[], gasto=S.liquido?R.gastos_liquido:R.gastos_bruto;
  const entrada=S.liquido?R.entradas_fixas:R.entradas_total;

  let proj=null;
  if(limpo && c===mesCorrente()){
    const d=new Date(), dia=d.getDate(), dias=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
    const av=lanc.filter(x=>x.origem==="avista").reduce((s,x)=>s+ +(S.liquido?x.valor_liquido:x.valor),0);
    if(dia<dias && av>0) proj=+gasto+(av/dia)*(dias-dia);
  }

  // "quanto ainda cabe": os gastos já incluem fixos e parcelas gerados por preparar_mes;
  // no líquido, rateios (ex.: empréstimo feito para outra pessoa) ficam fora dos dois lados
  const sobra=entrada-gasto;
  const pct=entrada>0?Math.min(100,gasto/entrada*100):(gasto>0?100:0);
  const corBar=pct>=100?"var(--er)":pct>=85?"var(--wr)":"var(--ok)";
  let porDia="";
  if(limpo && c===mesCorrente() && sobra>0){
    const d=new Date(), rest=new Date(d.getFullYear(),d.getMonth()+1,0).getDate()-d.getDate()+1;
    porDia='<div class="pordia">'+brl(sobra/rest)+' por dia nos próximos '+rest+(rest>1?' dias':' dia')+'</div>';
  }
  let h=segVisao()+'<div class="hero"><div class="lbl"><span>'+(sobra<0?'Passou do limite de ':'Ainda cabe em ')+
    MESES[S.mes]+'</span>'+
    '<div class="seg"><button data-lq="0"'+(S.liquido?"":' class="on"')+'>Bruto</button>'+
    '<button data-lq="1"'+(S.liquido?' class="on"':"")+'>Líquido</button></div></div>'+
    '<div class="val '+(sobra<0?"er":"")+'">'+brl(Math.abs(sobra))+'</div>'+porDia+
    '<div class="barra"><i style="width:'+pct.toFixed(1)+'%;background:'+corBar+'"></i></div>'+
    '<div class="barlbl"><span>'+(entrada>0?Math.round(gasto/entrada*100)+'% das entradas':'sem entradas')+'</span>'+
    '<span>'+brl(gasto)+' / '+brl(entrada)+'</span></div><div class="duo">'+
    '<div><small>Entradas</small><b class="ok">'+brl(entrada)+'</b></div>'+
    '<div><small>Gastos</small><b>'+brl(gasto)+'</b></div></div>'+
    (proj!==null?'<div class="mu" style="font-size:.78rem;margin-top:11px">No ritmo de hoje, o mês '+
      'deve fechar em <b style="color:var(--tx)">'+brl(proj)+'</b> de gastos.</div>':'')+'</div>';

  const estouro=(gc.data||[]).filter(x=>+x.valor_esperado>0 && +x.valor_bruto>+x.valor_esperado);
  const avisos=[];
  if(sobra<0) avisos.push(["er","&#9888;&#65039;","Saldo negativo",
    "As saídas superaram as entradas em "+brl(Math.abs(sobra))+"."]);
  estouro.forEach(x=>avisos.push(["","&#128201;","Orçamento estourado em "+x.categoria,
    brl(x.valor_bruto)+" de "+brl(x.valor_esperado)+", "+Math.round(x.valor_bruto/x.valor_esperado*100)+"% do limite."]));
  if((pe.data||[]).length) avisos.push(["","&#9999;&#65039;",(pe.data.length)+" lançamentos incompletos",
    "Sem categoria ou sem forma de pagamento. Veja em Pendências, no fim da tela."]);
  h+=avisos.map(a=>'<div class="alerta '+a[0]+'"><span class="ic">'+a[1]+'</span>'+
    '<span><b>'+esc(a[2])+'</b>'+esc(a[3])+'</span></div>').join("");

  const fs=(fa.data||[]).filter(x=>Math.abs(x.valor)>0.004);
  if(fs.length){
    const tf=fs.reduce((s,x)=>s+ +x.valor,0);
    h+=secao("faturas","Faturas · "+brl(tf),
      '<div class="lista">'+fs.map(f=>
      '<button class="item" data-fat="'+f.conta_id+'" data-nome="'+esc(f.conta)+'" data-v="'+f.valor+
      '" data-pg="'+(f.pago?1:0)+'"><span class="dot" style="background:'+(f.pago?"var(--ok)":"var(--wr)")+
      '"></span><span class="ct"><span class="nm">'+esc(f.conta)+'</span><span class="mt">'+
      (f.pago?"paga":"em aberto")+'</span></span><span class="vl">'+brl(f.valor)+
      '</span></button>').join("")+'</div>');
  }

  {
    const ens=en.data||[], te=ens.reduce((s,x)=>s+ +x.valor,0);
    h+=secao("entradas","Entradas"+(te?' · '+brl(te):''),
      '<div class="lista">'+ens.map(e=>
      '<button class="item" data-ent="'+e.id+'">'+
      '<span class="dot" style="background:'+(e.recebido?"var(--ok)":"var(--mu)")+'"></span>'+
      '<span class="ct"><span class="nm">'+esc(e.descricao)+'</span><span class="mt">'+
      (e.recebido?"recebida":"a receber")+(e.recorrente?" · repete todo mês":"")+
      '</span></span><span class="vl ok">'+brl(e.valor)+'</span></button>').join("")+
      '<button class="item" id="novaEnt"><span class="dot" style="background:var(--ac)"></span>'+
      '<span class="ct"><span class="nm" style="color:#b9a6ff">+ nova entrada</span></span></button></div>');
  }

  if(ar.data?.length){
    h+=secao("areceber","A receber",
      '<div class="rolo">'+ar.data.map(p=>{
      const pend=Number(p.pendente)||0;
      return '<button class="pcard" data-pes="'+p.pessoa_id+'" data-nome="'+esc(p.pessoa)+'">'+
        '<small>'+esc(p.pessoa)+'</small><b>'+brl(p.total)+'</b>'+
        '<span class="tag '+(pend>0?"pend":"quit")+'">'+(pend>0?brl(pend)+" pendente":"recebido")+
        '</span></button>';}).join("")+'</div>');
  }

  h+='<h2>Lançamentos</h2><div class="busca">'+
     '<input class="inp" id="qBusca" placeholder="Buscar descrição…" value="'+esc(S.busca)+'">'+
     '<button class="tg'+(S.noAno?" on":"")+'" id="qAno">Ano</button></div>';
  if(!lanc.length) h+='<div class="lista"><div class="vazio">Nada por aqui ainda.</div></div>';
  else [["avista","À vista"],["parcelado","Parcelados"],["fixo","Contas fixas"]].forEach(([k,rot])=>{
    const g=lanc.filter(x=>x.origem===k);
    if(!g.length) return;
    const s=g.reduce((a,x)=>a+Number(S.liquido?x.valor_liquido:x.valor),0);
    h+=subsecao("lanc-"+k,rot+' <i>'+g.length+'</i>','<b>'+brl(s)+'</b>',
      '<div class="lista">'+g.map(x=>linha(x)).join("")+'</div>');
  });

  if(gc.data?.length){
    const mx=Math.max(...gc.data.map(x=>Math.abs(x.valor_bruto)))||1;
    h+=secao("categoria","Por categoria",
      '<div class="mu" style="font-size:.76rem;margin:-4px 0 8px">'+
       'Toque numa categoria para definir o limite do mês.</div><div class="lista">'+gc.data.map(x=>{
      const orc=Number(x.valor_esperado)||0, pct=orc?Math.round(x.valor_bruto/orc*100):null;
      const cls=pct===null?"":pct>100?"er":pct>80?"wr":"ok";
      const larg=orc?Math.min(100,Math.max(2,pct)):Math.max(2,Math.round(Math.abs(x.valor_bruto)/mx*100));
      return '<button class="cat" data-orc="'+x.categoria_id+'" data-nome="'+esc(x.categoria)+
        '" data-lim="'+orc+'"><div class="l"><span>'+esc(x.categoria)+'</span>'+
        '<span class="mu">'+brl(x.valor_bruto)+(orc?' <small>de '+brl(orc)+'</small>':'')+'</span></div>'+
        '<div class="barra"><i class="'+cls+'" style="width:'+larg+'%'+
        (orc?'':';background:'+(x.cor_fundo||"var(--ac)"))+'"></i></div></button>';
    }).join("")+'</div>');
  }

  if((pe.data||[]).length){
    h+=secao("pendencias","Pendências · "+pe.data.length,
      '<div class="lista">'+pe.data.map(x=>
      '<button class="item" data-corr="'+x.id+'"><span class="dot" style="background:var(--wr)"></span>'+
      '<span class="ct"><span class="nm">'+esc(x.descricao)+'</span><span class="mt">'+
      esc([MESES[+x.competencia.slice(5,7)-1].slice(0,3)+"/"+x.competencia.slice(2,4),
           x.categoria_nome?null:"sem categoria", x.conta_nome?null:"sem forma de pagamento"]
          .filter(Boolean).join(" · "))+'</span></span><span class="vl">'+brl(x.valor)+
      '</span></button>').join("")+'</div>');
  }
  h+='<div style="height:30px"></div>';
  alvo.innerHTML=h;
  alvo.querySelectorAll("details[data-sec]").forEach(d=>
    d.addEventListener("toggle",()=>{ S.secoes[d.dataset.sec]=d.open; }));

  const acha=id=>lanc.find(x=>x.id===id)||(pe.data||[]).find(x=>x.id===id);
  ligarVisao(alvo);
  alvo.querySelectorAll("[data-lq]").forEach(b=>b.onclick=()=>{S.liquido=b.dataset.lq==="1";
    try{localStorage.setItem("liquido",S.liquido?"1":"0");}catch{}telaMes();});
  alvo.querySelectorAll(".pcard").forEach(b=>b.onclick=()=>sheetReceber(b.dataset.pes,b.dataset.nome));
  alvo.querySelectorAll("[data-fat]").forEach(b=>b.onclick=()=>
    sheetFatura(b.dataset.fat,b.dataset.nome,+b.dataset.v,b.dataset.pg==="1"));
  alvo.querySelectorAll("[data-orc]").forEach(b=>b.onclick=()=>
    sheetOrcamento(b.dataset.orc,b.dataset.nome,+b.dataset.lim));
  alvo.querySelectorAll("[data-ent]").forEach(b=>b.onclick=()=>
    sheetEntrada((en.data||[]).find(z=>z.id===b.dataset.ent)));
  alvo.querySelectorAll("[data-corr]").forEach(b=>b.onclick=()=>sheetItem(acha(b.dataset.corr)));
  alvo.querySelectorAll("[data-id]").forEach(b=>b.onclick=()=>sheetItem(acha(b.dataset.id)));
  const bNova=alvo.querySelector("#novaEnt");
  if(bNova) bNova.onclick=()=>sheetEntrada(null);
  ligarSwipe(alvo,id=>formEventos(sheet("Editar",formHTML(acha(id))),acha(id)),
                  id=>confirmarExclusao(acha(id)));
  const qb=$("#qBusca");
  let t; qb.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{S.busca=qb.value.trim();telaMes();},350);};
  $("#qAno").onclick=()=>{S.noAno=!S.noAno;telaMes();};
  if(S.busca){qb.focus();qb.setSelectionRange(qb.value.length,qb.value.length);}
}

export function linha(x,deb){
  const meta=[x.data_compra?x.data_compra.slice(8,10)+"/"+x.data_compra.slice(5,7):"",
              x.conta_nome].filter(Boolean).join(" · ");
  const bd=x.parcela_num?'<span class="bdg">'+x.parcela_num+(x.parcelas_total?"/"+x.parcelas_total:"")+"</span>":
           (x.origem==="fixo"?'<span class="bdg">'+(x.pago?"pago":"fixo")+"</span>":"");
  const mes=S.noAno?'<span class="bdg">'+MESES[+x.competencia.slice(5,7)-1].slice(0,3)+"</span>":"";
  // rateado 100% (ex.: empréstimo feito para outra pessoa): não é gasto seu
  const terc=deb!==true && +x.valor>0 && x.valor_liquido!=null && Math.abs(+x.valor_liquido)<0.005;
  const parcial=deb!==true && S.liquido && !terc && x.valor_liquido!=null && Math.abs(+x.valor_liquido- +x.valor)>0.004;
  return '<div class="swipe'+(terc?" terc":"")+'" data-sw="'+x.id+'"><div class="acoes">'+
    '<button type="button" class="ed">Editar</button>'+
    '<button type="button" class="ex">Excluir</button></div>'+
    '<button class="item" data-id="'+x.id+'"><span class="dot" style="background:'+
    (x.categoria_cor||"#555")+'"></span><span class="ct"><span class="nm">'+esc(x.descricao)+bd+mes+
    (terc?'<span class="bdg terc">de terceiro</span>':'')+
    '</span><span class="mt">'+esc(meta||"sem tipo")+'</span></span>'+
    (deb===true // débito: entrada +verde, saída vermelha (=== evita o índice do .map)
      ?'<span class="vl '+(x.valor<0?"ok":"er")+'">'+(x.valor<0?"+":"")+brl(Math.abs(x.valor))+'</span>'
      :parcial?'<span class="vl">'+brl(x.valor_liquido)+'<small class="bruto">'+brl(x.valor)+'</small></span>'
      :'<span class="vl'+(x.valor<0?" ok":"")+'">'+brl(x.valor)+'</span>')+'</button></div>';
}

/* deslizar para editar ou excluir */
export function ligarSwipe(raiz,onEd,onEx){
  let alvo=null,x0=0,y0=0,dir=null;
  const fecha=()=>raiz.querySelectorAll(".swipe.aberto").forEach(s=>s.classList.remove("aberto"));
  raiz.addEventListener("touchstart",e=>{
    const s=e.target.closest(".swipe");
    if(!s){fecha();alvo=null;return;}
    if(!s.classList.contains("aberto")) fecha();
    alvo=s; x0=e.touches[0].clientX; y0=e.touches[0].clientY; dir=null;},{passive:true});
  raiz.addEventListener("touchmove",e=>{
    if(!alvo) return;
    const dx=e.touches[0].clientX-x0, dy=e.touches[0].clientY-y0;
    if(dir===null){ if(Math.abs(dx)<7&&Math.abs(dy)<7) return;
      dir=Math.abs(dx)>Math.abs(dy)?"h":"v"; }
    if(dir!=="h") return;
    const it=alvo.querySelector(".item");
    const base=alvo.classList.contains("aberto")?-144:0;
    it.style.transition="none";
    it.style.transform="translateX("+Math.max(-150,Math.min(0,base+dx))+"px)";},{passive:true});
  raiz.addEventListener("touchend",()=>{
    if(!alvo){dir=null;return;}
    const it=alvo.querySelector(".item");
    const m=/-?[\d.]+/.exec(it.style.transform||"");
    const cur=m?parseFloat(m[0]):0;
    it.style.transition=""; it.style.transform="";
    if(dir==="h") alvo.classList.toggle("aberto",cur<-62);
    alvo=null; dir=null;});
  raiz.querySelectorAll(".swipe .ed").forEach(b=>b.onclick=e=>{
    e.stopPropagation(); fecha(); onEd(b.closest(".swipe").dataset.sw);});
  raiz.querySelectorAll(".swipe .ex").forEach(b=>b.onclick=e=>{
    e.stopPropagation(); fecha(); onEx(b.closest(".swipe").dataset.sw);});
}

/* exclusão sempre pede confirmação */
export function confirmarExclusao(x){
  if(!x) return;
  const bg=sheet("Excluir lançamento",
    '<p class="mu" style="margin:-6px 0 16px;line-height:1.5">Excluir <b style="color:var(--tx)">'+
    esc(x.descricao)+'</b> de '+brl(x.valor)+'? Essa ação não tem desfazer.</p>'+
    '<button class="btn per" id="xUm">Excluir'+(x.compra_id?" só esta parcela":"")+'</button>'+
    (x.compra_id?'<div style="height:10px"></div>'+
      '<button class="btn per" id="xTodas">Excluir todas as parcelas da compra</button>':'')+
    '<div style="height:10px"></div><button class="btn sec" id="xNao">Cancelar</button>');
  bg.querySelector("#xUm").onclick=()=>excluir(sb.from("lancamento").delete().eq("id",x.id));
  const bt=bg.querySelector("#xTodas");
  if(bt) bt.onclick=()=>excluir(sb.from("lancamento").delete().eq("compra_id",x.compra_id));
  bg.querySelector("#xNao").onclick=fechar;
}

/* ---------------- novo lançamento ---------------- */
export function sheetNovoLancamento(){
  const C=S.cad;
  let modo="avista";
  const bg=sheet("Novo lançamento",
    '<div class="chips" id="nmModo" style="margin-bottom:14px">'+
      [["avista","À vista"],["parcelado","Parcelado"],["fixo","Conta fixa"]].map((m,i)=>
      '<button type="button" class="chip'+(i===0?" on":"")+'" data-m="'+m[0]+'">'+m[1]+"</button>").join("")+'</div>'+
    '<label class="campo"><span>Descrição</span><input class="inp" id="nDesc" placeholder="Supermercado, assinatura…"></label>'+
    '<div class="linha2"><label class="campo"><span id="nValorLabel">Valor</span>'+
      '<input class="inp" id="nValor" inputmode="decimal" placeholder="0,00"></label>'+
    '<label class="campo" id="nDataBox"><span>Data</span><input class="inp" type="date" id="nData" value="'+hojeISO()+'"></label></div>'+
    '<div class="mu" id="nResumoParc" style="margin:-6px 0 12px"></div>'+
    '<div class="linha2"><label class="campo"><span>Categoria</span><select class="inp" id="nCat"><option value="">—</option>'+
      C.cat.map(c=>'<option value="'+c.id+'">'+esc(c.nome)+'</option>').join("")+'</select></label>'+
    '<label class="campo"><span>Forma de pagamento</span><select class="inp" id="nConta"><option value="">—</option>'+
      C.contas.map(c=>'<option value="'+c.id+'">'+esc(c.nome)+'</option>').join("")+'</select></label></div>'+
    segSinal("n",false)+
    '<div id="nExtra"></div>'+
    '<div class="grupo" style="margin-top:18px"><span>Dividir com alguém</span></div>'+
    '<div class="chips" id="nPessoas">'+C.pessoas.map(p=>
      '<button type="button" class="chip" data-p="'+p.id+'">'+esc(p.nome)+'</button>').join("")+'</div>'+
    '<div id="nRateios"></div>'+
    '<div style="height:16px"></div><button class="btn" id="nOk">Lançar</button>');

  const extra=bg.querySelector("#nExtra");
  function valorParcela(){
    const total=num(bg.querySelector("#nValor").value);
    const n=parseInt(bg.querySelector("#nTot")?.value,10)||1;
    return isNaN(total)?NaN:Math.round(total/n*100)/100;
  }
  function atualizarResumoParc(){
    const resumo=bg.querySelector("#nResumoParc");
    if(modo!=="parcelado"){ resumo.textContent=""; return; }
    const total=num(bg.querySelector("#nValor").value);
    const n=parseInt(bg.querySelector("#nTot")?.value,10)||1;
    if(isNaN(total)||total===0||n<1){ resumo.textContent=""; return; }
    const vp=valorParcela();
    resumo.textContent=n+"x "+brl(vp)+" (total "+brl(total)+")";
  }
  bg.querySelector("#nValor").addEventListener("input",atualizarResumoParc);
  function pintaExtra(){
    bg.querySelector("#nValorLabel").textContent=
      modo==="parcelado"?"Valor total da compra":modo==="fixo"?"Valor por mês":"Valor";
    if(modo==="parcelado"){
      extra.innerHTML='<div class="linha2"><label class="campo"><span>Parcelas</span>'+
        '<input class="inp" type="number" min="1" max="60" id="nTot" value="2"></label>'+
        '<label class="campo"><span>Esta é a parcela nº</span>'+
        '<input class="inp" type="number" min="1" id="nNum" value="1"></label></div>'+
        '<label class="sw">Lançar as próximas parcelas nos meses seguintes<input type="checkbox" id="nRep" checked></label>';
      extra.querySelector("#nTot").addEventListener("input",atualizarResumoParc);
    } else if(modo==="fixo"){
      extra.innerHTML='<div class="linha2"><label class="campo"><span>Primeiro mês</span>'+
        '<input class="inp" type="month" id="nIni" value="'+comp().slice(0,7)+'"></label>'+
        '<label class="campo"><span>Repetir por (meses)</span>'+
        '<input class="inp" type="number" min="1" max="120" id="nMeses" placeholder="sem fim"></label></div>'+
        '<label class="campo"><span>Vence no dia (opcional)</span>'+
        '<input class="inp" type="number" min="1" max="31" id="nVenc" placeholder="—"></label>'+
        '<div class="mu" id="nResumoFixo" style="font-size:.78rem;line-height:1.5;margin:-2px 0 0"></div>';
      const resumo=()=>{
        const ini=extra.querySelector("#nIni").value, n=parseInt(extra.querySelector("#nMeses").value,10);
        const el=extra.querySelector("#nResumoFixo");
        if(!ini){ el.textContent=""; return; }
        const [a,m]=ini.split("-").map(Number), rot=(y,mm)=>MESES[mm].slice(0,3).toLowerCase()+"/"+String(y).slice(2);
        const hoje=mesCorrente().slice(0,7), retro=ini<hoje;
        if(n>=1){
          const f=new Date(a,m-1+n-1,1);
          el.textContent="Lança "+n+(n>1?" meses":" mês")+", de "+rot(a,m-1)+" a "+rot(f.getFullYear(),f.getMonth())+
            " (numerados 1/"+n+" a "+n+"/"+n+")."+(retro?" Os meses anteriores ao atual entram automaticamente.":"");
        } else el.textContent="Sem fim: lança de "+rot(a,m-1)+(retro?" até o mês atual":"")+
          " e continua todo mês até você desativar."+(retro?" Os meses anteriores ao atual entram automaticamente.":"");
      };
      extra.querySelector("#nIni").addEventListener("input",resumo);
      extra.querySelector("#nMeses").addEventListener("input",resumo);
      resumo();
    } else extra.innerHTML="";
  }
  pintaExtra(); atualizarResumoParc();
  ligarSinal(bg,"n");
  bg.querySelector("#nConta").onchange=ev=>{
    const deb=contaEhDebito(ev.target.value), bp=bg.querySelector('#nmModo [data-m="parcelado"]');
    bg.querySelector("#nSinal").classList.toggle("hide",!deb);
    bp.disabled=deb; bp.style.opacity=deb?.35:"";
    if(deb && modo==="parcelado"){ bg.querySelector('#nmModo [data-m="avista"]').click();
      toast("Débito sai da conta na hora, então não é parcelado. Lançado como à vista."); }
  };
  bg.querySelectorAll("#nmModo .chip").forEach(b=>b.onclick=()=>{
    modo=b.dataset.m; pintaExtra(); atualizarResumoParc();
    bg.querySelectorAll("#nmModo .chip").forEach(o=>o.classList.toggle("on",o===b));
    bg.querySelector("#nDataBox").classList.toggle("hide",modo==="fixo");
  });

  const pessoasSel=new Set();
  function pintaRateios(){
    const rt=bg.querySelector("#nRateios");
    if(!pessoasSel.size){ rt.innerHTML=""; return; }
    rt.innerHTML=[...pessoasSel].map(pid=>{
      const nome=(C.pessoas.find(p=>p.id===pid)||{}).nome||"";
      return '<div class="rat"><span class="nm">'+esc(nome)+'</span>'+
        '<select class="inp un" data-rt="'+pid+'" data-f="tipo">'+
        '<option value="percentual">%</option><option value="valor">R$</option></select>'+
        '<input class="inp qtd" data-rt="'+pid+'" data-f="qtd" inputmode="decimal" placeholder="0"></div>';
    }).join("");
  }
  bg.querySelectorAll("#nPessoas .chip").forEach(b=>b.onclick=()=>{
    const pid=b.dataset.p;
    b.classList.toggle("on");
    b.classList.contains("on")?pessoasSel.add(pid):pessoasSel.delete(pid);
    pintaRateios();
  });

  bg.querySelector("#nOk").onclick=async e=>{
    const btn=e.currentTarget;
    const desc=bg.querySelector("#nDesc").value.trim();
    const valorDigitado=num(bg.querySelector("#nValor").value);
    if(!desc) return toast("Informe a descrição.","e");
    if(isNaN(valorDigitado)||valorDigitado===0) return toast("Informe um valor.","e");
    const catId=bg.querySelector("#nCat").value||null;
    const contaId=bg.querySelector("#nConta").value||null;
    let valor=modo==="parcelado"?valorParcela():valorDigitado;
    if(contaEhDebito(contaId)) valor=aplicaSinal(bg,"n",valor);
    if(modo==="parcelado" && contaEhDebito(contaId))
      return toast("Débito não é parcelado. Escolha À vista ou outra forma de pagamento.","e");

    let rateios=[], invalido=false;
    pessoasSel.forEach(pid=>{
      const tp=bg.querySelector('[data-rt="'+pid+'"][data-f="tipo"]').value;
      const q=num(bg.querySelector('[data-rt="'+pid+'"][data-f="qtd"]').value);
      if(isNaN(q)||q<=0) invalido=true;
      rateios.push({pessoa_id:pid,percentual:tp==="percentual"?q:null,valor:tp==="valor"?q:null});
    });
    if(invalido) return toast("Preencha o valor da divisão de cada pessoa.","e");

    let iniFixo=null, mesesFixo=null;
    if(modo==="fixo"){
      iniFixo=bg.querySelector("#nIni").value;
      const mv=bg.querySelector("#nMeses").value.trim();
      mesesFixo=mv?parseInt(mv,10):null;
      if(!iniFixo) return toast("Informe o primeiro mês.","e");
      if(mv && !(mesesFixo>=1 && mesesFixo<=120)) return toast("Repetir por: de 1 a 120 meses, ou vazio para sem fim.","e");
      // conta fixa guarda a divisão em %: R$ vira % do valor mensal
      if(rateios.some(r=>r.valor!=null && Math.abs(r.valor)>Math.abs(valor)))
        return toast("A parte de alguém é maior que o valor mensal.","e");
    }

    btn.disabled=true; btn.textContent="Lançando…";
    try{
      if(modo==="fixo"){
        const {data,error}=await sb.rpc("criar_conta_fixa",{p:{
          nome:desc,valor,mes_inicio:iniFixo+"-01",meses:mesesFixo,
          categoria_id:catId,conta_id:contaId,
          dia_vencimento:parseInt(bg.querySelector("#nVenc").value,10)||null,
          rateios:rateios.map(r=>({pessoa_id:r.pessoa_id,
            percentual:r.percentual!=null?r.percentual:Math.round(Math.abs(r.valor/valor)*10000)/100}))
        }});
        if(error) throw error;
        fechar(); toast("Conta fixa criada: "+data.lancamentos+(data.lancamentos>1?" meses lançados.":" mês lançado.")+
          (data.sem_fim?" Os próximos entram sozinhos.":"")); carregar();
        return;
      } else {
        const {data,error}=await sb.rpc("novo_lancamento",{p:{
          modo,competencia:comp(),descricao:desc,valor,
          data:bg.querySelector("#nData").value||null,
          categoria_id:catId,conta_id:contaId,
          parcelas_total:modo==="parcelado"?(parseInt(bg.querySelector("#nTot").value,10)||1):1,
          parcela_atual:modo==="parcelado"?(parseInt(bg.querySelector("#nNum").value,10)||1):1,
          repetir:modo==="parcelado"?bg.querySelector("#nRep").checked:true,
          rateios
        }});
        if(error) throw error;
        if(data?.competencia && data.competencia!==comp()){
          const i=+data.competencia.slice(5,7)-1;
          fechar(); toast("Lançado na fatura de "+MESES[i]+"/"+data.competencia.slice(2,4)+"."); carregar();
          return;
        }
      }
      fechar(); toast("Lançado."); carregar();
    }catch(err){
      btn.disabled=false; btn.textContent="Lançar";
      erro(err);
    }
  };
}

/* débito: saída (positivo) ou entrada (negativo) */
function segSinal(p,entrada,oculto=true){
  return '<div class="campo'+(oculto?" hide":"")+'" id="'+p+'Sinal" style="margin-bottom:12px"><span>No débito, esse valor é</span>'+
    '<div class="seg sinal"><button type="button" data-sn="saida"'+(entrada?"":' class="on"')+'>Saída</button>'+
    '<button type="button" data-sn="entrada"'+(entrada?' class="on"':"")+'>Entrada</button></div></div>';
}
function ligarSinal(bg,p){
  bg.querySelectorAll("#"+p+"Sinal [data-sn]").forEach(b=>b.onclick=()=>
    bg.querySelectorAll("#"+p+"Sinal [data-sn]").forEach(o=>o.classList.toggle("on",o===b)));
}
const aplicaSinal=(bg,p,v)=>bg.querySelector("#"+p+'Sinal [data-sn="entrada"].on')?-Math.abs(v):Math.abs(v);

/* ---------------- editar lançamento ---------------- */
export function formHTML(x){
  const C=S.cad;
  return '<label class="campo"><span>Descrição</span><input class="inp" id="fDesc" value="'+
      esc(x.descricao||"")+'"></label>'+
    '<div class="linha2"><label class="campo"><span>Valor</span><input class="inp" id="fValor" inputmode="decimal" value="'+
      (contaEhDebito(x.conta_id)?Math.abs(x.valor):Number(x.valor)).toFixed(2).replace(".",",")+'"></label>'+
    '<label class="campo"><span>Data</span><input class="inp" type="date" id="fData" value="'+
      (x.data_compra||"")+'"></label></div>'+
    '<div class="linha2"><label class="campo"><span>Categoria</span><select class="inp" id="fCat"><option value="">—</option>'+
      C.todasCat.map(c=>'<option value="'+c.id+'"'+(c.id===x.categoria_id?" selected":"")+'>'+esc(c.nome)+'</option>').join("")+
      '</select></label>'+
    '<label class="campo"><span>Forma de pagamento</span><select class="inp" id="fConta"><option value="">—</option>'+
      C.todasContas.map(c=>'<option value="'+c.id+'"'+(c.id===x.conta_id?" selected":"")+'>'+esc(c.nome)+'</option>').join("")+
      '</select></label></div>'+
    segSinal("f",x.valor<0,!contaEhDebito(x.conta_id))+
    '<div style="height:14px"></div><button class="btn" id="fOk">Salvar</button>';
}
export function formEventos(bg,x){
  ligarSinal(bg,"f");
  bg.querySelector("#fConta").addEventListener("change",ev=>
    bg.querySelector("#fSinal").classList.toggle("hide",!contaEhDebito(ev.target.value)));
  bg.querySelector("#fOk").onclick=async e=>{
    const btn=e.currentTarget;
    const desc=bg.querySelector("#fDesc").value.trim();
    const contaId=bg.querySelector("#fConta").value||null;
    let valor=num(bg.querySelector("#fValor").value);
    if(!desc) return toast("Informe a descrição.","e");
    if(isNaN(valor)||valor===0) return toast("Informe um valor.","e");
    if(contaEhDebito(contaId)) valor=aplicaSinal(bg,"f",valor);
    const dataNova=bg.querySelector("#fData").value||null;
    const dados={descricao:desc,valor,data_compra:dataNova,
      categoria_id:bg.querySelector("#fCat").value||null,
      conta_id:contaId};
    btn.disabled=true; btn.textContent="Salvando…";
    // Só recalcula a competência se a data ou a forma de pagamento mudaram. Parcelas e fixos
    // guardam a data da compra original: recalcular direto jogaria a parcela 5/10 no mês da 1/10.
    // Então desloca pela diferença entre a competência sugerida antes e depois da mudança.
    const mudou=dataNova!==(x.data_compra||null) || contaId!==(x.conta_id||null);
    if(dataNova && mudou){
      const sug=(conta,data)=>sb.rpc("sugerir_competencia",{p_conta:conta,p_data:data});
      const serie=x.origem==="parcelado"||x.origem==="fixo";
      const [rn,ra]=await Promise.all([sug(contaId,dataNova),
        serie&&x.data_compra?sug(x.conta_id||null,x.data_compra):Promise.resolve({data:null})]);
      const e1=rn.error||ra.error;
      if(e1){ btn.disabled=false; btn.textContent="Salvar"; return erro(e1); }
      if(!serie||!x.competencia) dados.competencia=rn.data;
      else if(ra.data){
        const meses=c=>+c.slice(0,4)*12+ +c.slice(5,7)-1;
        const alvo=meses(x.competencia)+meses(rn.data)-meses(ra.data);
        dados.competencia=Math.floor(alvo/12)+"-"+String(alvo%12+1).padStart(2,"0")+"-01";
      }
      // série sem data antiga: mantém a competência atual
    }
    const {error}=await sb.from("lancamento").update(dados).eq("id",x.id);
    btn.disabled=false; btn.textContent="Salvar";
    if(error) return erro(error);
    fechar();
    if(dados.competencia && dados.competencia!==x.competencia){
      const i=+dados.competencia.slice(5,7)-1;
      toast("Salvo. Movido para a fatura de "+MESES[i]+"/"+dados.competencia.slice(2,4)+".");
    } else toast("Salvo.");
    carregar();
  };
}

/* ---------------- fatura ---------------- */
export async function sheetFatura(contaId,nome,valor,pago){
  const {data,error}=await sb.from("v_lancamento").select("*")
    .eq("competencia",comp()).eq("conta_id",contaId)
    .order("data_compra",{ascending:false,nullsFirst:false});
  if(error) return erro(error);
  const its=data||[];
  const bg=sheet(nome,
    '<div class="mu" style="margin:-8px 0 12px;font-size:.86rem">'+its.length+' lançamentos · '+
    '<b style="color:var(--tx)">'+brl(valor)+'</b></div>'+
    '<label class="sw">Fatura paga<input type="checkbox" id="fPago"'+(pago?" checked":"")+'></label>'+
    '<div class="lista" style="margin-top:8px;max-height:48dvh;overflow:auto">'+
    (its.length?its.map(x=>'<div class="item"><span class="dot" style="background:'+
      (x.categoria_cor||"#555")+'"></span><span class="ct"><span class="nm">'+esc(x.descricao)+
      (x.parcela_num?'<span class="bdg">'+x.parcela_num+"/"+x.parcelas_total+"</span>":"")+
      '</span><span class="mt">'+esc([x.data_compra?x.data_compra.slice(8,10)+"/"+x.data_compra.slice(5,7):"",
      x.categoria_nome].filter(Boolean).join(" · "))+'</span></span><span class="vl">'+
      brl(x.valor)+'</span></div>').join("")
      :'<div class="vazio">Nada nesta fatura.</div>')+'</div>');
  bg.querySelector("#fPago").onchange=async e=>{
    const p=e.target.checked;
    const {error}=await sb.from("fatura").upsert({conta_id:contaId,competencia:comp(),pago:p,
      data_pagamento:p?hojeISO():null},{onConflict:"conta_id,competencia"});
    if(error) return erro(error);
    toast(p?"Fatura marcada como paga.":"Fatura reaberta."); carregar();};
}

/* ---------------- orçamento ---------------- */
export function sheetOrcamento(catId,nome,atual){
  const bg=sheet("Limite de "+nome,
    '<label class="campo"><span>Limite mensal</span><input class="inp" id="oVal" inputmode="decimal" '+
    'placeholder="0,00" value="'+(atual>0?Number(atual).toFixed(2).replace(".",","):"")+'"></label>'+
    '<label class="sw">Aplicar deste mês até dezembro<input type="checkbox" id="oProp" checked></label>'+
    '<div class="mu" style="font-size:.76rem;margin:4px 0 0">Deixe em branco para remover o limite. '+
    'Quando o gasto passar de 80% a barra fica amarela, e acima de 100% vermelha, com aviso no topo da tela.</div>'+
    '<div style="height:14px"></div><button class="btn" id="oOk">Salvar</button>');
  bg.querySelector("#oOk").onclick=async e=>{
    const btn=e.currentTarget, v=num(bg.querySelector("#oVal").value);
    btn.disabled=true; btn.textContent="Salvando…";
    const {error}=await sb.rpc("definir_orcamento",{p_categoria:catId,p_competencia:comp(),
      p_valor:isNaN(v)?null:v,p_propagar:bg.querySelector("#oProp").checked});
    btn.disabled=false; btn.textContent="Salvar";
    if(error) return erro(error);
    fechar(); toast("Limite salvo."); carregar();};
}

/* ---------------- a receber ---------------- */
export async function sheetReceber(pid,nome){
  const [it,tot,ses]=await Promise.all([
    sb.from("rateio").select("id,recebido,percentual,valor,valor_recebido,data_recebimento,"+
      "lancamento:lancamento_id(descricao,valor,competencia)").eq("pessoa_id",pid),
    sb.from("v_a_receber_pessoa").select("*").eq("pessoa_id",pid).maybeSingle(),
    sb.auth.getSession()]);
  const podeEmail=(ses.data?.session?.user?.email||"").toLowerCase()===EMAIL_DONO;
  if(it.error) return erro(it.error);
  const mes=(it.data||[]).filter(r=>r.lancamento&&r.lancamento.competencia===comp());
  const T=tot.data||{pendente:0,itens:0,desde:null};
  const parte=r=>r.valor!=null?Number(r.valor):Math.round(Number(r.lancamento.valor)*Number(r.percentual))/100;
  const dataBR=d=>d?d.slice(8,10)+"/"+d.slice(5,7):"";
  const bg=sheet(nome,
    '<div class="kpis" style="margin:-4px 0 14px"><div class="kpi"><small>Em aberto no total</small>'+
    '<b class="'+(+T.pendente>0?"wr":"ok")+'">'+brl(T.pendente)+'</b></div>'+
    '<div class="kpi"><small>Itens pendentes</small><b>'+T.itens+
    (T.desde?' <span class="mu" style="font-size:.7rem">desde '+
      MESES[+T.desde.slice(5,7)-1].slice(0,3)+"/"+T.desde.slice(2,4)+'</span>':'')+'</b></div></div>'+
    '<div class="mu" style="font-size:.76rem;margin:-4px 0 8px">Toque num item para registrar quanto foi recebido.</div>'+
    '<div class="lista">'+(mes.length?mes.map(r=>{
      const v=parte(r), dif=r.recebido&&r.valor_recebido!=null&&Math.abs(+r.valor_recebido-v)>0.004;
      const mt=r.recebido
        ?"recebido"+(r.data_recebimento?" em "+dataBR(r.data_recebimento):"")+(dif?" · combinado "+brl(v):"")
        :(r.percentual?r.percentual+"% de "+brl(r.lancamento.valor):"valor combinado")+" · pendente";
      return '<button class="item" data-r="'+r.id+'"><span class="dot" style="background:'+
        (r.recebido?(dif?"var(--wr)":"var(--ok)"):"var(--mu)")+'"></span><span class="ct"><span class="nm">'+
        esc(r.lancamento.descricao)+'</span><span class="mt">'+mt+'</span></span>'+
        '<span class="vl'+(r.recebido?" ok":"")+'">'+brl(dif?r.valor_recebido:v)+'</span></button>';}).join("")
      :'<div class="vazio">Nada neste mês.</div>')+'</div>'+
    '<div style="height:12px"></div>'+
    (podeEmail&&mes.some(r=>!r.recebido)?'<button class="btn sec" id="rEmail">Enviar cobrança do mês por e-mail</button>'+
      '<div style="height:10px"></div>':'')+
    (mes.some(r=>!r.recebido)?'<button class="btn sec" id="rMes">Marcar o mês inteiro como recebido (valor combinado)</button>'+
      '<div style="height:10px"></div>':'')+
    (+T.pendente>0?'<button class="btn sec" id="rTudo">Quitar tudo que está em aberto</button>'+
      '<div style="height:10px"></div>':'')+
    '<button class="btn" id="okR">Pronto</button>');
  bg.querySelectorAll("[data-r]").forEach(b=>b.onclick=()=>{
    const r=mes.find(x=>x.id===b.dataset.r);
    if(r) sheetRecebimento(r,parte(r),()=>sheetReceber(pid,nome));
  });
  const quitar=mc=>async e=>{
    const btn=e.currentTarget, antes=btn.textContent;
    btn.disabled=true; btn.textContent="Marcando…";
    const {data,error}=await sb.rpc("marcar_recebido",{p_pessoa:pid,p_competencia:mc});
    btn.disabled=false; btn.textContent=antes;
    if(error) return erro(error);
    fechar(); toast(data+" item(ns) marcado(s) como recebido."); carregar();};
  const be=bg.querySelector("#rEmail");
  if(be) be.onclick=()=>sheetEmailCobranca(nome,mes.filter(r=>!r.recebido).map(r=>({d:r.lancamento.descricao,v:parte(r)})),
    ()=>sheetReceber(pid,nome));
  const bm=bg.querySelector("#rMes"); if(bm) bm.onclick=quitar(comp());
  const bt=bg.querySelector("#rTudo"); if(bt) bt.onclick=quitar(null);
  bg.querySelector("#okR").onclick=()=>{fechar();carregar();};
}

/* cobrança por e-mail (só para o dono): abre o app de e-mail já preenchido com os pendentes do mês */
const EMAIL_DONO="leonardorgabriel8@gmail.com";
const CHAVE_DEST="cobrancaEmailDest";
function sheetEmailCobranca(nome,itens,voltar){
  const mesTxt=MESES[S.mes]+"/"+S.ano, total=itens.reduce((s,x)=>s+x.v,0);
  const bg=sheet("Cobrança de "+nome,
    '<div class="mu" style="margin:-8px 0 14px;font-size:.86rem">'+itens.length+' itens pendentes de '+mesTxt+
      ' · <b style="color:var(--tx)">'+brl(total)+'</b></div>'+
    '<label class="campo"><span>E-mail do destinatário</span><input class="inp" id="eDest" type="email" '+
      'inputmode="email" autocomplete="email" placeholder="nome@exemplo.com" value="'+
      esc(localStorage.getItem(CHAVE_DEST)||"")+'"></label>'+
    '<div class="mu" style="font-size:.76rem;margin:4px 0 0">Abre o seu app de e-mail com a mensagem pronta; é só conferir e enviar.</div>'+
    '<div style="height:14px"></div><button class="btn" id="eOk">Abrir e-mail</button>'+
    '<div style="height:10px"></div><button class="btn sec" id="eVoltar">Voltar</button>');
  const inp=bg.querySelector("#eDest"); inp.focus();
  bg.querySelector("#eOk").onclick=()=>{
    const dest=inp.value.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest)){ toast("Informe um e-mail válido."); inp.focus(); return; }
    localStorage.setItem(CHAVE_DEST,dest);
    const corpo="Oi, "+nome+"!\n\nSegue o que ficou pendente de "+mesTxt+":\n\n"+
      itens.map(x=>"• "+x.d+": "+brl(x.v)).join("\n")+
      "\n\nTotal: "+brl(total)+"\n\nObrigado!";
    location.href="mailto:"+encodeURIComponent(dest)+"?subject="+
      encodeURIComponent("Valores de "+mesTxt)+"&body="+encodeURIComponent(corpo);
  };
  bg.querySelector("#eVoltar").onclick=voltar;
}

/* registrar o recebimento de um rateio: valor combinado ou outro valor (que passa a ser o valor final) */
function sheetRecebimento(r,parte,voltar){
  const outro=r.recebido&&r.valor_recebido!=null&&Math.abs(+r.valor_recebido-parte)>0.004;
  const bg=sheet(r.lancamento.descricao,
    '<div class="mu" style="margin:-8px 0 14px;font-size:.86rem">Parte combinada: <b style="color:var(--tx)">'+
      brl(parte)+'</b>'+(r.percentual?' ('+r.percentual+'% de '+brl(r.lancamento.valor)+')':'')+'</div>'+
    '<div class="campo" style="margin-bottom:12px"><span>Quanto foi recebido</span>'+
      '<div class="seg sinal"><button type="button" data-q="total"'+(outro?"":' class="on"')+'>Valor combinado</button>'+
      '<button type="button" data-q="outro"'+(outro?' class="on"':"")+'>Outro valor</button></div></div>'+
    '<div class="linha2"><label class="campo'+(outro?"":" hide")+'" id="qValBox"><span>Valor recebido</span>'+
      '<input class="inp" id="qVal" inputmode="decimal" placeholder="0,00" value="'+
      (outro?Number(r.valor_recebido).toFixed(2).replace(".",","):"")+'"></label>'+
    '<label class="campo"><span>Recebido em</span><input class="inp" type="date" id="qData" value="'+
      (r.data_recebimento||hojeISO())+'"></label></div>'+
    '<div class="mu" style="font-size:.76rem;margin:2px 0 0;line-height:1.5">Com outro valor, ele passa a ser o valor final '+
      'desse item: o saldo do mês e o que você tem a receber usam o que realmente entrou.</div>'+
    '<div style="height:14px"></div><button class="btn" id="qOk">Registrar recebimento</button>'+
    (r.recebido?'<div style="height:10px"></div><button class="btn per" id="qDesf">Marcar como não recebido</button>':'')+
    '<div style="height:10px"></div><button class="btn sec" id="qVoltar">Voltar</button>');
  let modo=outro?"outro":"total";
  bg.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{
    modo=b.dataset.q;
    bg.querySelectorAll("[data-q]").forEach(o=>o.classList.toggle("on",o===b));
    bg.querySelector("#qValBox").classList.toggle("hide",modo!=="outro");
    if(modo==="outro") bg.querySelector("#qVal").focus();
  });
  const salvar=async dados=>{
    const {error}=await sb.from("rateio").update(dados).eq("id",r.id);
    if(error) return erro(error);
    toast(dados.recebido?"Recebimento registrado.":"Marcado como não recebido."); voltar();
  };
  bg.querySelector("#qOk").onclick=()=>{
    const data=bg.querySelector("#qData").value||hojeISO();
    let v=null;
    if(modo==="outro"){
      v=num(bg.querySelector("#qVal").value);
      if(isNaN(v)||v<0) return toast("Informe o valor recebido (0 ou mais).","e");
      if(Math.abs(v-parte)<0.005) v=null;     // igual ao combinado: guarda como valor cheio
    }
    salvar({recebido:true,data_recebimento:data,valor_recebido:v});
  };
  const d=bg.querySelector("#qDesf");
  if(d) d.onclick=()=>salvar({recebido:false,data_recebimento:null,valor_recebido:null});
  bg.querySelector("#qVoltar").onclick=voltar;
}

/* ---------------- entradas ---------------- */
export function sheetEntrada(x){
  const novo=!x;
  x=x||{descricao:"",valor:"",recorrente:true,recebido:false};
  const bg=sheet(novo?"Nova entrada":"Editar entrada",
    '<label class="campo"><span>Descrição</span><input class="inp" id="eDesc" value="'+
      esc(x.descricao||"")+'" placeholder="Salário, aluguel recebido…"></label>'+
    '<label class="campo"><span>Valor</span><input class="inp" id="eValor" inputmode="decimal" '+
      'placeholder="0,00" value="'+(novo?"":Number(x.valor).toFixed(2).replace(".",","))+'"></label>'+
    '<label class="sw">Repete todo mês<input type="checkbox" id="eRec"'+(x.recorrente?" checked":"")+'></label>'+
    '<label class="sw">Já recebida<input type="checkbox" id="eOk"'+(x.recebido?" checked":"")+'></label>'+
    '<div class="mu" style="font-size:.76rem;margin:6px 0 0">Marcada para repetir, ela é criada sozinha '+
    'quando você abrir um mês novo.</div>'+
    '<div style="height:14px"></div><button class="btn" id="eSalvar">'+(novo?"Criar":"Salvar")+'</button>'+
    (novo?"":'<div style="height:10px"></div><button class="btn per" id="eDel">Excluir</button>'));

  bg.querySelector("#eSalvar").onclick=async ev=>{
    const btn=ev.currentTarget;
    const d=bg.querySelector("#eDesc").value.trim(), v=num(bg.querySelector("#eValor").value);
    if(!d) return toast("Informe a descrição.","e");
    if(isNaN(v)) return toast("Informe um valor válido.","e");
    const rec=bg.querySelector("#eOk").checked;
    const dados={descricao:d,valor:v,recorrente:bg.querySelector("#eRec").checked,
      recebido:rec,data_recebimento:rec?hojeISO():null};
    btn.disabled=true; btn.textContent="Salvando…";
    const {error}=novo?await sb.from("entrada").insert({...dados,competencia:comp()})
                      :await sb.from("entrada").update(dados).eq("id",x.id);
    btn.disabled=false; btn.textContent=novo?"Criar":"Salvar";
    if(error) return erro(error);
    fechar(); toast("Salvo."); carregar();
  };

  const d=bg.querySelector("#eDel");
  d&&(d.onclick=async()=>{
    const {error}=await sb.from("entrada").delete().eq("id",x.id);
    if(error) return erro(error);
    fechar(); toast("Excluída."); carregar();});
}

/* ---------------- item: ações ---------------- */
export function sheetItem(x){
  if(!x)return;
  const meta=[x.data_compra,x.conta_nome,x.categoria_nome].filter(Boolean).join(" · ");
  const bg=sheet(x.descricao,
    '<div class="mu" style="margin:-8px 0 16px;font-size:.86rem">'+brl(x.valor)+
      (meta?" · "+esc(meta):"")+'</div>'+
    (x.origem==="fixo"?'<label class="sw">Pago neste mês<input type="checkbox" id="iPago"'+
      (x.pago?" checked":"")+"></label>"+
      '<button class="btn sec" id="iRec">Editar conta fixa (prazo e parcelas)</button><div style="height:10px"></div>':"")+
    '<button class="btn sec" id="iEd">Editar</button><div style="height:10px"></div>'+
    '<button class="btn per" id="iEx">Excluir</button>');
  bg.querySelector("#iPago")?.addEventListener("change",async e=>{
    const {error}=await sb.from("lancamento").update({pago:e.target.checked,
      data_pagamento:e.target.checked?hojeISO():null}).eq("id",x.id);
    if(error) return erro(error);
    toast(e.target.checked?"Marcado como pago.":"Marcado como a pagar."); carregar();});
  const bRec=bg.querySelector("#iRec");
  if(bRec) bRec.onclick=()=>sheetEditarFixo(x);
  bg.querySelector("#iEd").onclick=()=>formEventos(sheet("Editar",formHTML(x)),x);
  bg.querySelector("#iEx").onclick=()=>confirmarExclusao(x);
}

/* ---------------- editar conta fixa (prazo e parcelas) ---------------- */
async function sheetEditarFixo(x){
  const {data:rec,error}=await sb.from("recorrencia").select("*").eq("id",x.recorrencia_id).single();
  if(error) return erro(error);
  const C=S.cad;
  const temPrazo=rec.parcelas_total!=null;
  const mesRef=MESES[+x.competencia.slice(5,7)-1]+"/"+x.competencia.slice(2,4);
  const bg=sheet("Editar conta fixa",
    '<label class="campo"><span>Nome</span><input class="inp" id="rNome" value="'+esc(rec.nome||"")+'"></label>'+
    '<div class="linha2"><label class="campo"><span>Valor</span><input class="inp" id="rValor" inputmode="decimal" value="'+
      Number(rec.valor_padrao||0).toFixed(2).replace(".",",")+'"></label>'+
    '<label class="campo"><span>Vence no dia</span><input class="inp" type="number" min="1" max="31" id="rVenc" placeholder="—" value="'+
      (rec.dia_vencimento||"")+'"></label></div>'+
    '<div class="linha2"><label class="campo"><span>Categoria</span><select class="inp" id="rCat"><option value="">—</option>'+
      C.todasCat.map(c=>'<option value="'+c.id+'"'+(c.id===rec.categoria_id?" selected":"")+'>'+esc(c.nome)+'</option>').join("")+
      '</select></label>'+
    '<label class="campo"><span>Forma de pagamento</span><select class="inp" id="rConta"><option value="">—</option>'+
      C.todasContas.map(c=>'<option value="'+c.id+'"'+(c.id===rec.conta_id?" selected":"")+'>'+esc(c.nome)+'</option>').join("")+
      '</select></label></div>'+
    '<label class="campo"><span>Até quando (opcional)</span><input class="inp" type="month" id="rFim" value="'+
      (rec.mes_fim?rec.mes_fim.slice(0,7):"")+'"></label>'+
    '<label class="sw">Tem prazo definido (parcelas)<input type="checkbox" id="rTemPrazo"'+(temPrazo?" checked":"")+'></label>'+
    '<div id="rParcBox" class="'+(temPrazo?"":"hide")+'"><div class="linha2">'+
      '<label class="campo"><span>Parcela atual (em '+mesRef+')</span>'+
      '<input class="inp" type="number" min="1" id="rParcAtual" value="'+(x.parcela_num||"")+'"></label>'+
      '<label class="campo"><span>Total de parcelas</span><input class="inp" type="number" min="1" id="rParcTotal" value="'+
      (rec.parcelas_total||"")+'"></label></div>'+
      '<div class="mu" style="font-size:.76rem;margin:4px 0 0">Os meses já lançados dessa conta são '+
      'atualizados automaticamente com o número de parcela correspondente.</div></div>'+
    '<label class="sw">Conta ativa<input type="checkbox" id="rAtivo"'+(rec.ativo?" checked":"")+'></label>'+
    '<div style="height:14px"></div><button class="btn" id="rOk">Salvar</button>');

  bg.querySelector("#rTemPrazo").onchange=ev=>
    bg.querySelector("#rParcBox").classList.toggle("hide",!ev.target.checked);

  bg.querySelector("#rOk").onclick=async e=>{
    const btn=e.currentTarget;
    const nome=bg.querySelector("#rNome").value.trim();
    if(!nome) return toast("Informe o nome.","e");
    const valor=num(bg.querySelector("#rValor").value);
    if(isNaN(valor)||valor<=0) return toast("Informe um valor válido.","e");
    const temPrazoAgora=bg.querySelector("#rTemPrazo").checked;
    let parcAtual=null, parcTotal=null;
    if(temPrazoAgora){
      parcAtual=parseInt(bg.querySelector("#rParcAtual").value,10);
      parcTotal=parseInt(bg.querySelector("#rParcTotal").value,10);
      if(!parcAtual||!parcTotal||parcAtual>parcTotal)
        return toast("Informe a parcela atual e o total de parcelas corretamente.","e");
    }
    btn.disabled=true; btn.textContent="Salvando…";
    const {data,error:e2}=await sb.rpc("definir_recorrencia",{p:{
      id:rec.id,nome,valor_padrao:valor,
      categoria_id:bg.querySelector("#rCat").value||null,
      conta_id:bg.querySelector("#rConta").value||null,
      dia_vencimento:bg.querySelector("#rVenc").value||null,
      mes_fim:bg.querySelector("#rFim").value?bg.querySelector("#rFim").value+"-01":null,
      parcelas_total:temPrazoAgora?parcTotal:null,
      parcela_referencia:temPrazoAgora?parcAtual:null,
      competencia_referencia:temPrazoAgora?x.competencia:null,
      ativo:bg.querySelector("#rAtivo").checked
    }});
    btn.disabled=false; btn.textContent="Salvar";
    if(e2) return erro(e2);
    fechar(); toast("Salvo. "+(data?.atualizados||0)+" lançamento(s) atualizado(s)."); carregar();
  };
}

async function excluir(p){ const {error}=await p; if(error)return erro(error);
  fechar(); toast("Excluído."); carregar(); }
