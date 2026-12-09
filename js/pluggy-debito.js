import {sb} from "./supabase-client.js";
import {S} from "./estado.js";
import {esc, brl, toast, erro, sheet, fechar} from "./util.js";
import {souDono, DONO} from "./openfinance.js";

const T_MAPA="pluggy_debito_conta";
const T_TRANS="pluggy_debito_transacao";
const AUTO_KEY="pluggy-debito-ultima-tentativa";
const INTERVALO_AUTO=24*60*60*1000;

async function chamar(action){
  const {data,error}=await sb.functions.invoke("sync-pluggy",{body:{action}});
  if(error||data?.erro){
    let msg=data?.erro||error?.message||"Não foi possível sincronizar a Pluggy.";
    try{ msg=(await error.context.json()).erro||msg; }catch{}
    throw new Error(msg);
  }
  return data;
}

async function buscarMapas(){
  const {data,error}=await sb.from(T_MAPA).select("*").eq("user_id",DONO).order("pluggy_account_name");
  if(error) throw error;
  return data||[];
}

const FALHA_KEY="pluggy-debito-ultima-falha";
const INTERVALO_RETRY=60*60*1000;

export async function sincronizarDebito(){
  try{
    const r=await chamar("sync_debit");
    try{ localStorage.setItem(AUTO_KEY,String(Date.now())); localStorage.removeItem(FALHA_KEY); }catch{}
    return r;
  }catch(e){
    // A failure must not block the automatic sync for a whole day; retry after an hour.
    try{ localStorage.setItem(FALHA_KEY,String(Date.now())); }catch{}
    throw e;
  }
}

function dataHoraBR(iso){
  const d=new Date(iso);
  return isNaN(d)?null:d.toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
}

export async function carregarPluggyDebito(mes){
  if(!(await souDono())) return {disponivel:false,mapas:[],transacoes:[],aviso:null};
  try{
    let mapas=await buscarMapas();
    const ultima=Math.max(0,...mapas.map(x=>Date.parse(x.sincronizado_em||"")||0));
    let ultimaTentativa=0, ultimaFalha=0;
    try{
      ultimaTentativa=Number(localStorage.getItem(AUTO_KEY))||0;
      ultimaFalha=Number(localStorage.getItem(FALHA_KEY))||0;
    }catch{}
    let aviso=null;
    if(mapas.length && Date.now()-Math.max(ultima,ultimaTentativa)>=INTERVALO_AUTO
       && Date.now()-ultimaFalha>=INTERVALO_RETRY){
      try{ await sincronizarDebito(); mapas=await buscarMapas(); }
      catch(e){ aviso=e.message; }
    }
    const mesRef=String(mes).slice(0,7);
    const ini=mesRef+"-01";
    const fimD=new Date(+mesRef.slice(0,4),+mesRef.slice(5,7),1);
    const fim=fimD.getFullYear()+"-"+String(fimD.getMonth()+1).padStart(2,"0")+"-01";
    const ids=mapas.map(x=>x.pluggy_account_id);
    let transacoes=[];
    if(ids.length){
      const {data,error}=await sb.from(T_TRANS).select("pluggy_id,pluggy_account_id,data,descricao,valor,status,categoria,operation_type")
        .in("pluggy_account_id",ids).gte("data",ini).lt("data",fim).order("data",{ascending:false}).limit(2000);
      if(error) throw error;
      transacoes=data||[];
    }
    return {disponivel:true,mapas,transacoes,aviso};
  }catch(error){
    return {disponivel:true,mapas:[],transacoes:[],aviso:error.message||String(error)};
  }
}

/* O caixa acumulado inclui os lançamentos manuais antigos. No mês atual, troca-se
   somente o efeito das contas vinculadas pelo saldo bancário Pluggy; o histórico
   mensal permanece intacto e nenhuma linha de crédito é consultada ou alterada. */
export async function saldoPluggyAjustado(dados,caixaInicio,mes){
  const mesAtual=new Date().toISOString().slice(0,7);
  const ativos=(dados?.mapas||[]).filter(x=>x.ativado_em && x.saldo_atual!=null &&
    mes>=String(x.ativado_em).slice(0,7) && mes>=mesAtual);
  if(!ativos.length) return null;
  const fimD=new Date(+mes.slice(0,4),+mes.slice(5,7),0);
  const fim=fimD.getFullYear()+"-"+String(fimD.getMonth()+1).padStart(2,"0")+"-"+
    String(fimD.getDate()).padStart(2,"0");
  const fimCompetencia=fim;
  const ids=ativos.map(x=>x.conta_id);
  let manual=0, inicio=(caixaInicio||"2026-11-01").slice(0,10), offset=0;
  while(true){
    const {data,error}=await sb.from("v_lancamento").select("conta_id,competencia,data_compra,valor")
      .in("conta_id",ids).gte("competencia",inicio).lte("competencia",fimCompetencia)
      .order("competencia").order("id").range(offset,offset+999);
    if(error) throw error;
    const rows=data||[];
    manual+=rows.filter(x=>!x.data_compra||x.data_compra<=fim)
      .reduce((s,x)=>s+(Number(x.valor)||0),0);
    if(rows.length<1000) break;
    offset+=1000;
  }
  const saldo=ativos.reduce((s,x)=>s+(Number(x.saldo_atual)||0),0);
  return saldo-manual;
}

/* o.titulo e o.acao (HTML) substituem o cabeçalho padrão: em Débito > Competência este card faz as vezes do resumo do mês */
export async function blocoPluggyDebito(dados,contasInternas,o={}){
  if(!dados?.disponivel) return "";
  const mapas=dados.mapas||[];
  const contas=contasInternas||[];
  const total=mapas.filter(x=>x.saldo_atual!=null).reduce((s,x)=>s+Number(x.saldo_atual),0);
  const cards=mapas.length?mapas.map(x=>{
    const local=contas.find(c=>c.id===x.conta_id);
    return '<div class="item"><span class="dot" style="background:var(--ok)"></span><span class="ct">'+
      '<span class="nm">'+esc(x.pluggy_account_name||"Conta bancária")+'</span><span class="mt">'+
      esc(local?.nome||"Conta Débito")+' · saldo atualizado '+
      (x.saldo_atualizado_em?new Date(x.saldo_atualizado_em).toLocaleString("pt-BR"):"aguardando sincronização")+
      '</span></span><b class="vl">'+(x.saldo_atual==null?"—":brl(x.saldo_atual))+'</b></div>';
  }).join(""):"<div class=\"vazio\">Nenhuma conta bancária Pluggy vinculada.</div>";
  const tx=(dados.transacoes||[]).slice(0,50);
  const extrato=tx.length?'<div class="lista">'+tx.map(t=>
    '<div class="item"><span class="dot" style="background:'+(t.status==="PENDING"?"var(--wr)":"var(--ac)")+'"></span>'+ 
    '<span class="ct"><span class="nm">'+esc(t.descricao||"Movimentação bancária")+'</span><span class="mt">'+
    (t.data?String(t.data).split("-").reverse().join("/"):"")+' · '+esc(t.categoria||t.operation_type||"sem categoria")+
    (t.status?" · "+esc(t.status):"")+'</span></span>'+(t.valor==null?'<b class="vl">—</b>':
    '<b class="vl '+(+t.valor>0?"ok":+t.valor<0?"er":"")+'">'+(+t.valor>0?"+":"")+brl(t.valor)+'</b>')+'</div>'
  ).join("")+'</div>':'<div class="vazio">Nenhuma transação Pluggy neste mês.</div>';
  return '<div class="hero"><div class="lbl"><span>'+esc(o.titulo||"Contas bancárias Pluggy")+'</span>'+(o.acao||'<span>'+mapas.length+' vinculada(s)</span>')+'</div>'+ 
    '<div class="val">'+(mapas.length?brl(total):"—")+'</div>'+cards+
    '<div class="mu" style="font-size:.76rem;line-height:1.5;margin-top:12px">'+
    'O saldo da carteira deste mês substitui o efeito dos lançamentos manuais das contas vinculadas. '+
    'O corte da integração é 01/11/2026; o extrato busca transações desde essa data. '+
    'O histórico manual anterior é preservado. O extrato ainda não cria lançamentos categorizados em Mês/Ano; '+
    'não altera compras ou faturas de crédito.</div></div>'+ 
    (dados.aviso?'<div class="alerta" style="margin-top:10px"><span class="ic">&#9888;</span><span>'+esc(dados.aviso)+'</span></div>':"")+ 
    '<div class="grupo"><span>Contas automáticas</span><button class="chip" id="pdbMap">+ vincular</button></div>'+ 
    (!mapas.length?'<div class="lista"><div class="vazio">Vincule uma conta bancária para iniciar.</div></div>':"")+ 
    '<div class="grupo"><span>Extrato Pluggy do mês <i>'+tx.length+'</i></span><button class="chip" id="pdbSync">Sincronizar agora</button></div>'+extrato;
}

export function ligarPluggyDebito(alvo,contasInternas,onAtualizar){
  const mapBtn=alvo.querySelector("#pdbMap");
  if(mapBtn) mapBtn.onclick=()=>sheetVincular(contasInternas,onAtualizar);
  const syncBtn=alvo.querySelector("#pdbSync");
  if(syncBtn) syncBtn.onclick=async()=>{
    syncBtn.disabled=true; syncBtn.textContent="Sincronizando…";
    try{
      const r=await sincronizarDebito();
      const quando=r.itemAtualizadoEm?dataHoraBR(r.itemAtualizadoEm):null;
      const idade=quando?" Dados da conexão de "+quando+".":"";
      toast(r.refreshStatus==="proxy_auto_sync"
        ? r.transacoes+" transações lidas. MeuPluggy atualiza a conexão automaticamente; o app leu o snapshot disponível."+idade
        : r.refreshStatus==="triggered"
          ? r.transacoes+" transações lidas. A atualização no banco ainda não terminou; sincronize de novo em alguns minutos."+idade
          : r.transacoes+" transações bancárias sincronizadas."+idade);
      onAtualizar();
    }
    catch(e){ erro(e); syncBtn.disabled=false; syncBtn.textContent="Sincronizar agora"; }
  };
}

async function sheetVincular(contasInternas,onAtualizar){
  let bancos;
  try{ bancos=(await chamar("debit_accounts")).contas||[]; }
  catch(e){ return erro(e); }
  const mapas=await buscarMapas().catch(()=>[]);
  const usadosPluggy=new Set(mapas.map(x=>x.pluggy_account_id));
  const usadosInternos=new Set(mapas.map(x=>x.conta_id));
  const bancosLivres=bancos.filter(x=>!usadosPluggy.has(x.id));
  const contasLivres=(contasInternas||[]).filter(x=>x.especie==="debito"&&x.ativo&&!usadosInternos.has(x.id));
  if(!bancosLivres.length) return toast("Não há outra conta bancária Pluggy disponível para vincular.","e");
  if(!contasLivres.length) return toast("Cadastre outra forma de pagamento com espécie Débito antes de vincular.","e");
  const bg=sheet("Vincular conta bancária",
    '<div class="mu" style="font-size:.82rem;line-height:1.5;margin:-5px 0 14px">'+
    'O corte será 01/11/2026: o sincronismo busca as movimentações bancárias desde essa data. '+
    'O saldo bancário atual é usado para substituir o efeito manual na carteira. Cartões não são elegíveis.</div>'+
    '<label class="campo"><span>Conta da Pluggy</span><select class="inp" id="pdbExt">'+
    bancosLivres.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.nome)+
      (x.saldo==null?' · saldo indisponível':' · '+brl(x.saldo))+'</option>').join("")+'</select></label>'+ 
    '<label class="campo"><span>Conta Débito do app</span><select class="inp" id="pdbInt">'+
    contasLivres.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.nome)+'</option>').join("")+'</select></label>'+ 
    '<div style="height:12px"></div><button class="btn" id="pdbSave">Vincular</button>');
  bg.querySelector("#pdbSave").onclick=async e=>{
    const btn=e.currentTarget, pluggy=bancosLivres.find(x=>x.id===bg.querySelector("#pdbExt").value);
    if(pluggy?.saldo==null||!Number.isFinite(Number(pluggy.saldo)))
      return toast("A Pluggy não informou um saldo confiável para essa conta.","e");
    if(pluggy.moeda&&pluggy.moeda!=="BRL")
      return toast("A conta está em "+pluggy.moeda+"; o caixa do app só substitui saldos em BRL.","e");
    btn.disabled=true; btn.textContent="Vinculando…";
    const {data:sessionData}=await sb.auth.getSession();
    const {error}=await sb.from(T_MAPA).insert({user_id:sessionData.session.user.id,
      pluggy_account_id:pluggy.id,pluggy_account_name:pluggy.nome,
      conta_id:bg.querySelector("#pdbInt").value,moeda:pluggy.moeda||null});
    btn.disabled=false; btn.textContent="Vincular";
    if(error) return erro(error);
    fechar();
    try{ await sincronizarDebito(); }catch(err){ toast("Conta vinculada; sincronização pendente: "+err.message,"e"); }
    onAtualizar();
  };
}
