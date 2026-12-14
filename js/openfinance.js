import {sb} from "./supabase-client.js";
import {S, MESES} from "./estado.js";
import {$, esc, brl, toast, erro, sheet, fechar} from "./util.js";

/* Sandbox Open Finance (Pluggy). Só leitura: nada daqui vai para os lançamentos.
   A proteção real é o RLS de pluggy_transacao e a checagem na Edge Function;
   o DONO aqui só decide se o botão aparece. */
export const DONO="84591a7c-ebfc-4330-9d74-c09301009d11";

export async function souDono(){
  const {data}=await sb.auth.getSession();
  return data.session?.user?.id===DONO;
}

export async function telaOF(){
  const alvo=$("#t-of");
  if(!(await souDono())){ alvo.innerHTML='<div class="vazio">Indisponível.</div>'; return; }
  const ini=S.ano+"-"+String(S.mes+1).padStart(2,"0")+"-01";
  const fimD=new Date(S.ano,S.mes+1,1);
  const fim=fimD.getFullYear()+"-"+String(fimD.getMonth()+1).padStart(2,"0")+"-01";
  const COLS="pluggy_id,conta_pluggy,conta_nome,conta_tipo,data,competencia,descricao,valor,parcela_num,parcelas_total,status,categoria,op:payload->>operationType";
  // Cartão pela fatura (competência = vencimento - 1 mês), mais a seguinte, cujo maior
  // pagamento é a quitação desta. A conta corrente fica na aba Débito e caixa.
  const rc=await sb.from("pluggy_transacao").select(COLS).eq("conta_tipo","CREDIT")
    .in("competencia",[ini,fim]).order("data",{ascending:false});
  const error=rc.error;
  if(error){ alvo.innerHTML='<div class="vazio">'+esc(error.message)+'</div>'; return; }
  const seguintes=rc.data.filter(t=>t.competencia===fim);
  const data=rc.data.filter(t=>t.competencia===ini);
  const C=await dadosConciliacao(rc.data,ini);
  const ult=(await sb.from("pluggy_transacao").select("sincronizado_em").eq("user_id",DONO)
    .order("sincronizado_em",{ascending:false}).limit(1)).data?.[0]?.sincronizado_em;

  const linha=t=>{
    const c=C.estado(t);
    return '<div class="item"'+(c?' data-pg="'+esc(t.pluggy_id)+'" style="cursor:pointer"':'')+'>'+(!c?'':'<span title="'+(c==="falta"?"não lançado no app":c==="ignorado"?"ignorado":"conciliado")+'" style="flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:.72rem;font-weight:700;'+
      (c==="falta"?'background:var(--wr-s);color:var(--wr)">!':c==="ignorado"?'background:var(--s2);color:var(--mu)">–':'background:var(--ok-s);color:var(--ok)">✓')+'</span>')+''+
    '<span class="ct"><span class="nm">'+esc(t.descricao)+
    (t.parcelas_total?' <span class="bdg">'+t.parcela_num+'/'+t.parcelas_total+'</span>':'')+'</span>'+
    '<span class="mt">'+t.data.split("-").reverse().join("/")+' · '+esc(t.categoria||"sem categoria")+
    (t.parcelas_total?' · '+(t.parcelas_total-t.parcela_num?"faltam "+(t.parcelas_total-t.parcela_num):"última parcela"):'')+
    (t.status==="PENDING"?' · pendente':'')+
    (c==="falta"?'<br><span class="tag pend">não lançado no app</span>':
     c==="ignorado"?'<br><span class="tag">ignorado</span>':
     c?'<br><span class="tag quit">✓ '+esc(c.descricao)+'</span>':'')+'</span></span>'+
    '<b>'+brl(t.valor)+'</b></div>';};
  const soma=ts=>ts.reduce((s,t)=>s+Number(t.valor),0);
  // mais recente primeiro; no mesmo dia, maior valor primeiro
  const porData=(a,b)=>b.data.localeCompare(a.data)||Math.abs(b.valor)-Math.abs(a.valor);
  // parceladas: as que acabam antes primeiro, depois maior valor
  const porFim=(a,b)=>(a.parcelas_total-a.parcela_num)-(b.parcelas_total-b.parcela_num)||b.valor-a.valor;
  const secao=(titulo,ts,ord=porData)=>!ts.length?'':
    '<div class="grupo"><span>'+titulo+' <i>'+ts.length+'</i></span><b>'+brl(soma(ts))+'</b></div>'+
    '<div class="lista">'+[...ts].sort(ord).map(linha).join("")+'</div>';
  // Pagamento de fatura: no cartão vem como PAGAMENTO_FATURA / "Credit card payment";
  // na conta, como "Pagamento de fatura".
  const ehPagto=t=>t.op==="PAGAMENTO_FATURA" || t.categoria==="Credit card payment" ||
    /^pagamento de fatura/i.test(t.descricao||"");

  const porConta={};
  for(const t of data){ (porConta[t.conta_nome||"Conta"] ||= []).push(t); }
  const blocos=Object.entries(porConta).map(([nome,ts])=>{
    const pagtos=ts.filter(ehPagto), resto=ts.filter(t=>!ehPagto(t));
    const cartao=ts[0].conta_tipo==="CREDIT";
    if(cartao){
      const compras=resto.filter(t=>Number(t.valor)>0), estornos=resto.filter(t=>Number(t.valor)<=0);
      // O maior pagamento do ciclo quita a fatura anterior; os demais são antecipações desta.
      const maior=ts=>ts.reduce((m,t)=>Math.max(m,-Number(t.valor)),0);
      const quitAnt=maior(pagtos), antecip=Math.max(0,-soma(pagtos)-quitAnt);
      const total=soma(resto)-antecip;
      // Fatura fechada: o maior pagamento do ciclo seguinte é o valor que o Nubank cobrou.
      const pago=maior(seguintes.filter(t=>t.conta_nome===nome && ehPagto(t)));
      return '<div class="hero" style="margin-top:18px"><div class="lbl"><span>'+esc(nome)+
        ' · fatura '+MESES[S.mes].toLowerCase()+'</span></div>'+
        '<div class="val">'+brl(total)+'</div>'+
        (pago?'<div class="mu" style="font-size:.78rem;margin:-8px 0 12px">Valor pago ao Nubank: <b>'+brl(pago)+'</b>'+
          (Math.abs(pago-total)>=0.05?' · diferença '+brl(pago-total):' ✓')+'</div>':'')+
        (C.faltam?'<div class="mu" style="font-size:.78rem;margin:-8px 0 12px;color:var(--wr)">'+C.faltam+
          (C.faltam>1?' transações não encontradas':' transação não encontrada')+' nos seus lançamentos</div>':
          C.vinc?'<div class="mu" style="font-size:.78rem;margin:-8px 0 12px">Tudo conciliado com seus lançamentos ✓</div>':'')+
        '<div class="duo"><div><small>Compras</small><b>'+brl(soma(compras))+'</b></div>'+
        '<div><small>Estornos e créditos</small><b>'+brl(soma(estornos))+'</b></div>'+
        '<div><small>Antecipações</small><b>'+brl(-antecip)+'</b></div>'+
        '<div><small>Fatura anterior paga</small><b>'+brl(-quitAnt)+'</b></div></div></div>'+
        secao("Compras à vista",compras.filter(t=>!t.parcelas_total))+
        secao("Compras parceladas",compras.filter(t=>t.parcelas_total),porFim)+secao("Estornos e créditos",estornos)+
        secao("Pagamentos de fatura",pagtos);
    }
    return "";
  }).join("");

  alvo.innerHTML=
    '<div class="hero" style="margin-top:16px"><div class="lbl"><span>Open Finance (teste)</span></div>'+
    '<div class="mu" style="font-size:.82rem;line-height:1.5;margin-top:6px">'+
    'Transações recebidas da Pluggy em '+MESES[S.mes]+' '+S.ano+' (fatura do cartão; a conta corrente está em Débito e caixa). '+
    'Só leitura: não alteram seus lançamentos.<br>'+
    'Última sincronização: '+(ult?new Date(ult).toLocaleString("pt-BR"):"nunca")+'</div></div>'+
    '<button class="btn" id="bSyncOF" style="margin-top:14px">Sincronizar agora</button>'+
    (blocos||'<div class="vazio" style="margin-top:14px">Nenhuma transação neste mês.</div>')+
    '<div style="height:30px"></div>';

  alvo.querySelectorAll("[data-pg]").forEach(el=>el.onclick=()=>
    sheetConciliar(data.find(t=>t.pluggy_id===el.dataset.pg),C));

  $("#bSyncOF").onclick=async e=>{
    const b=e.currentTarget; b.disabled=true; b.textContent="Sincronizando…";
    const {data:r,error:er}=await sb.functions.invoke("sync-pluggy",{method:"POST"});
    if(er||r?.erro){
      let msg=r?.erro||er?.message;
      try{ msg=(await er.context.json()).erro||msg; }catch{}
      erro(msg);
    } else toast(r.transacoes+" transações de "+r.contas+" conta(s).");
    telaOF();
  };
}

/* ---------------- conciliação com lançamentos manuais ----------------
   Automática: mesmo valor (±1 centavo) e data próxima. À vista: até 7 dias de diferença.
   Parcelado: a data do lançamento é a da compra original, então desloca pelos meses da
   parcela antes de comparar, e prefere o mesmo número de parcela. Cada lançamento casa
   com uma transação só, as melhores combinações primeiro. Decisões do usuário (vincular,
   ignorar) ficam em pluggy_conciliacao e valem antes da comparação automática. */
const dias=(a,b)=>Math.abs((new Date(a)-new Date(b))/864e5);
const somaMeses=(d,n)=>{ const x=new Date(d+"T12:00:00"); x.setMonth(x.getMonth()+n); return x.toISOString().slice(0,10); };
const mesAnt=(c,n)=>somaMeses(c,n).slice(0,7)+"-01";

async function dadosConciliacao(trans,ini){
  const [rv,rk]=await Promise.all([sb.from("pluggy_conta_vinculo").select("conta_pluggy,conta_id"),
    sb.from("pluggy_conciliacao").select("pluggy_id,lancamento_id,ignorado,recusado")]);
  const vinc=Object.fromEntries((rv.data||[]).map(v=>[v.conta_pluggy,v.conta_id]));
  const dec=Object.fromEntries((rk.data||[]).map(k=>[k.pluggy_id,k]));
  const contas=[...new Set(Object.values(vinc))];
  // a competência manual pode cair um mês antes ou depois da fatura (compra perto do fechamento)
  const rl=contas.length?await sb.from("v_lancamento").select("id,descricao,valor,data_compra,competencia,parcela_num,parcelas_total,conta_id")
    .in("conta_id",contas).in("competencia",[mesAnt(ini,-1),ini,mesAnt(ini,1)]):{data:[]};
  const lanc=rl.data||[], porId=Object.fromEntries(lanc.map(l=>[l.id,l]));
  // vínculos manuais podem apontar para lançamentos de outra conta ou outro mês
  const fora=(rk.data||[]).map(k=>k.lancamento_id).filter(id=>id&&!porId[id]);
  if(fora.length) for(const l of (await sb.from("v_lancamento").select("id,descricao").in("id",fora)).data||[]) porId[l.id]=l;
  const par=new Map(), usados=new Set();
  const alvos=trans.filter(t=>vinc[t.conta_pluggy] && Number(t.valor)!==0);
  for(const t of alvos){ const d=dec[t.pluggy_id];
    if(d?.lancamento_id){ par.set(t.pluggy_id,porId[d.lancamento_id]||{id:d.lancamento_id,descricao:"lançamento vinculado"}); usados.add(d.lancamento_id); } }
  const pares=[];
  for(const t of alvos){
    if(par.has(t.pluggy_id)||dec[t.pluggy_id]?.ignorado) continue;
    for(const l of lanc){
      if(usados.has(l.id)||l.id===dec[t.pluggy_id]?.recusado||l.conta_id!==vinc[t.conta_pluggy]||Math.abs(Number(l.valor)-Number(t.valor))>0.011) continue;
      let sc;
      if(t.parcelas_total){
        if(!l.parcela_num) continue;
        const dd=l.data_compra?dias(somaMeses(l.data_compra,(t.parcela_num||1)-(l.parcela_num===t.parcela_num?1:l.parcela_num)),t.data):10;
        sc=(l.parcela_num===t.parcela_num?0:20)+(l.parcelas_total&&l.parcelas_total!==t.parcelas_total?10:0)+Math.min(dd,15)+(l.competencia===ini?0:5);
      } else {
        const dd=l.data_compra?dias(l.data_compra,t.data):99;
        if(dd>7) continue;
        sc=dd+(l.parcela_num>1?20:0)+(l.competencia===ini?0:3);
      }
      pares.push([sc,t.pluggy_id,l]);
    }
  }
  pares.sort((a,b)=>a[0]-b[0]);
  for(const [,pid,l] of pares) if(!par.has(pid)&&!usados.has(l.id)){ par.set(pid,l); usados.add(l.id); }
  const C={lanc,usados,dec,vinc,
    estado:t=>!vinc[t.conta_pluggy]||Number(t.valor)===0?null:par.get(t.pluggy_id)||(dec[t.pluggy_id]?.ignorado?"ignorado":"falta")};
  const daFatura=alvos.filter(t=>t.competencia===ini);
  C.faltam=daFatura.filter(t=>C.estado(t)==="falta").length;
  C.vinc=daFatura.length;
  return C;
}

async function decidir(pid,dados){
  const {error}=await sb.from("pluggy_conciliacao").upsert({pluggy_id:pid,lancamento_id:null,ignorado:false,...dados},
    {onConflict:"user_id,pluggy_id"});
  if(error) return erro(error);
  fechar(); telaOF();
}

function sheetConciliar(t,C){
  const est=C.estado(t), d=C.dec[t.pluggy_id];
  const info='<div class="mu" style="margin:-8px 0 12px;font-size:.86rem">'+esc(t.descricao)+' · '+
    t.data.split("-").reverse().join("/")+' · <b style="color:var(--tx)">'+brl(t.valor)+'</b></div>';
  if(est!=="falta"){
    const txt=est==="ignorado"?"Você marcou esta transação para ignorar.":
      "Conciliada com <b>"+esc(est.descricao)+"</b>"+(d?.lancamento_id?" (vínculo manual).":" (encontrada pelo valor e pela data).");
    const bg=sheet("Conciliação",info+'<div style="margin-bottom:14px">'+txt+'</div>'+
      (est==="ignorado"||d?.lancamento_id?'<button class="btn" id="cDes">Desfazer</button>':
        '<button class="btn sec" id="cNao">Não é este lançamento</button>'));
    const b1=bg.querySelector("#cDes"), b2=bg.querySelector("#cNao");
    if(b1) b1.onclick=async()=>{ const {error}=await sb.from("pluggy_conciliacao").delete().eq("pluggy_id",t.pluggy_id);
      if(error) return erro(error); fechar(); telaOF(); };
    // recusar o par automático: guarda o lançamento recusado para não sugerir de novo
    if(b2) b2.onclick=()=>decidir(t.pluggy_id,{recusado:est.id});
    return;
  }
  const conta=C.vinc[t.conta_pluggy];
  const sugest=C.lanc.filter(l=>!C.usados.has(l.id)&&l.conta_id===conta)
    .sort((a,b)=>Math.abs(a.valor-t.valor)-Math.abs(b.valor-t.valor)).slice(0,15);
  const itemL=l=>'<div class="item" data-l="'+l.id+'" style="cursor:pointer"><span class="ct"><span class="nm">'+esc(l.descricao)+
    (l.parcela_num?' <span class="bdg">'+l.parcela_num+'/'+(l.parcelas_total||"?")+'</span>':'')+'</span>'+
    '<span class="mt">'+[(l.data_compra||"").split("-").reverse().join("/"),l.conta_nome,
      l.competencia?"fatura "+MESES[+l.competencia.slice(5,7)-1].slice(0,3).toLowerCase()+"/"+l.competencia.slice(2,4):""]
      .filter(Boolean).map(esc).join(" · ")+'</span></span><b>'+brl(l.valor)+'</b></div>';
  const bg=sheet("Não encontrado no app",info+
    '<div class="mu" style="font-size:.82rem;margin-bottom:12px">Nenhum lançamento com o mesmo valor e data próxima. Escolha o que fazer:</div>'+
    '<button class="btn" id="cBus">Procurar o lançamento manual</button>'+
    '<div id="cBusBox" class="hide" style="margin-top:12px">'+
      '<input class="inp" id="cQ" placeholder="Nome ou valor do lançamento (qualquer conta e mês)">'+
      '<div class="mu" id="cBusInfo" style="font-size:.76rem;margin:8px 0 6px">Sugestões no Nubank Crédito, pelo valor mais próximo:</div>'+
      '<div class="lista" id="cRes" style="max-height:40dvh;overflow:auto">'+(sugest.map(itemL).join("")||'<div class="vazio">Nada por aqui.</div>')+'</div></div>'+
    '<button class="btn sec" id="cLan" style="margin-top:8px">Lançar no app</button>'+
    '<button class="btn sec" id="cIgn" style="margin-top:8px">Ignorar</button>');
  const ligarRes=()=>bg.querySelectorAll("#cRes [data-l]").forEach(el=>el.onclick=()=>decidir(t.pluggy_id,{lancamento_id:el.dataset.l}));
  ligarRes();
  bg.querySelector("#cBus").onclick=()=>{ bg.querySelector("#cBusBox").classList.remove("hide"); bg.querySelector("#cQ").focus(); };
  let tm=null, seq=0;
  bg.querySelector("#cQ").oninput=ev=>{
    clearTimeout(tm);
    tm=setTimeout(async()=>{
      const q=ev.target.value.trim(), n=seq+=1, res=bg.querySelector("#cRes"), inf=bg.querySelector("#cBusInfo");
      if(!q){ inf.textContent="Sugestões no Nubank Crédito, pelo valor mais próximo:"; res.innerHTML=sugest.map(itemL).join(""); ligarRes(); return; }
      const v=Number(q.replace(/[^\d,.-]/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",","."));
      let qr=sb.from("v_lancamento").select("id,descricao,valor,data_compra,competencia,parcela_num,parcelas_total,conta_nome");
      // número: valor com até R$ 1 de diferença; texto: parte do nome
      qr=/^[\d.,\sR$-]+$/.test(q)&&!isNaN(v)?qr.gte("valor",v-1).lte("valor",v+1):qr.ilike("descricao","%"+q+"%");
      const {data,error}=await qr.order("competencia",{ascending:false}).limit(40);
      if(n!==seq) return;
      if(error) return erro(error);
      const ls=(data||[]).filter(l=>!C.usados.has(l.id));
      inf.textContent=ls.length+" encontrado(s):";
      res.innerHTML=ls.map(itemL).join("")||'<div class="vazio">Nenhum lançamento encontrado.</div>';
      ligarRes();
    },300);
  };
  bg.querySelector("#cIgn").onclick=()=>decidir(t.pluggy_id,{ignorado:true});
  bg.querySelector("#cLan").onclick=async e=>{
    const b=e.currentTarget; b.disabled=true; b.textContent="Lançando…";
    const parc=t.parcelas_total>1;
    const {error}=await sb.rpc("novo_lancamento",{p:{
      modo:parc?"parcelado":"avista",competencia:t.competencia,
      descricao:String(t.descricao).replace(/\s*\d+\/\d+\s*$/,""),valor:Number(t.valor),
      // parcela: volta a data para a da compra original
      data:parc?somaMeses(t.data,1-(t.parcela_num||1)):t.data,
      categoria_id:null,conta_id:conta,
      parcelas_total:parc?t.parcelas_total:1,parcela_atual:parc?t.parcela_num:1,repetir:true,rateios:[]}});
    if(error){ b.disabled=false; b.textContent="Lançar no app"; return erro(error); }
    // o novo lançamento tem o mesmo valor e data: a conciliação automática já o encontra
    fechar(); toast("Lançado. Ajuste a categoria em Lançamentos."); telaOF();
  };
}
