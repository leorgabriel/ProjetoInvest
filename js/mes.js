import {sb} from "./supabase-client.js";
import {MESES, S} from "./estado.js";
import {$, esc, brl, comp, mesCorrente, hojeISO, num, toast, erro, sheet, fechar} from "./util.js";
import {carregar} from "./nav.js";
import {contaEhDebito} from "./debito.js";

/* linha de lançamento: ícone da categoria · descrição/sub · etiqueta · valor · ⋮ (só com mouse).
   A estrutura .swipe > .acoes + .item é a que ligarSwipe espera. o.semData: a data já está no grupo do dia */
export function linha(x,deb,o={}){
  const meta=[o.semData||!x.data_compra?"":x.data_compra.slice(8,10)+"/"+x.data_compra.slice(5,7),
              x.conta_nome].filter(Boolean).join(" · ");
  const cor=esc(x.categoria_cor||"#808080"), cat=x.categoria_nome||"";
  const bd=x.parcela_num?'<span class="bdg">'+x.parcela_num+(x.parcelas_total?"/"+x.parcelas_total:"")+"</span>":
           (x.origem==="fixo"?'<span class="bdg">'+(x.pago?"pago":"fixo")+"</span>":"");
  const mes=S.noAno?'<span class="bdg">'+MESES[+x.competencia.slice(5,7)-1].slice(0,3)+"</span>":"";
  // rateado 100% (ex.: empréstimo feito para outra pessoa): não é gasto seu
  const terc=deb!==true && +x.valor>0 && x.valor_liquido!=null && Math.abs(+x.valor_liquido)<0.005;
  const parcial=deb!==true && S.liquido && !terc && x.valor_liquido!=null && Math.abs(+x.valor_liquido- +x.valor)>0.004;
  return '<div class="swipe'+(terc?" terc":"")+'" data-sw="'+x.id+'"><div class="acoes">'+
    '<button type="button" class="ed">Editar</button>'+
    '<button type="button" class="ex">Excluir</button></div>'+
    '<button class="item" data-id="'+x.id+'"><span class="cat-ico cat-ico--g" style="--c:'+cor+'" aria-hidden="true">'+
    esc((cat||x.descricao||"?").trim()[0]?.toUpperCase()||"?")+'</span><span class="ct"><span class="nm">'+esc(x.descricao)+bd+mes+
    (terc?'<span class="bdg terc">de terceiro</span>':'')+
    '</span><span class="mt">'+esc(meta||"sem tipo")+'</span></span>'+
    (cat?'<span class="cat-tag" style="--c:'+cor+'">'+esc(cat)+'</span>':'')+
    (deb===true // débito: entrada +verde, saída vermelha (=== evita o índice do .map)
      ?'<span class="vl '+(x.valor<0?"ok":"er")+'">'+(x.valor<0?"+":"")+brl(Math.abs(x.valor))+'</span>'
      :parcial?'<span class="vl">'+brl(x.valor_liquido)+'<small class="bruto">'+brl(x.valor)+'</small></span>'
      :'<span class="vl'+(x.valor<0?" ok":"")+'">'+brl(x.valor)+'</span>')+'</button>'+
    '<button type="button" class="linha-lanc__menu" data-menu="'+x.id+'" aria-label="Ações de '+esc(x.descricao)+'">&#8942;</button></div>';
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
  /* ⋮ (com mouse): menu Editar / Excluir */
  raiz.querySelectorAll("[data-menu]").forEach(b=>b.onclick=e=>{
    e.stopPropagation(); fecharMenu();
    const id=b.dataset.menu, r=b.getBoundingClientRect(), m=document.createElement("div");
    m.className="menu-pop"; m.setAttribute("role","menu");
    m.innerHTML='<button type="button" role="menuitem" data-a="ed">Editar</button>'+
                '<button type="button" role="menuitem" data-a="ex" class="er">Excluir</button>';
    m.style.top=Math.min(r.bottom+4,innerHeight-100)+"px"; m.style.right=Math.max(8,innerWidth-r.right)+"px";
    m.querySelector('[data-a="ed"]').onclick=()=>{fecharMenu();onEd(id);};
    m.querySelector('[data-a="ex"]').onclick=()=>{fecharMenu();onEx(id);};
    document.body.appendChild(m); m.querySelector("button").focus();
    setTimeout(()=>document.addEventListener("click",fecharMenu,{once:true}));
  });
}
function fecharMenu(){ document.querySelectorAll(".menu-pop").forEach(m=>m.remove()); }
document.addEventListener("keydown",e=>{if(e.key==="Escape")fecharMenu();});
window.addEventListener("scroll",fecharMenu,{passive:true});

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
    segSinal("n",false,null)+
    '<div id="nExtra"></div>'+
    htmlRateios("n")+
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
    rotularSinal(bg,"n",ev.target.value);
    bp.disabled=deb; bp.style.opacity=deb?.35:"";
    if(deb && modo==="parcelado"){ bg.querySelector('#nmModo [data-m="avista"]').click();
      toast("Débito sai da conta na hora, então não é parcelado. Lançado como à vista."); }
  };
  bg.querySelectorAll("#nmModo .chip").forEach(b=>b.onclick=()=>{
    modo=b.dataset.m; pintaExtra(); atualizarResumoParc();
    bg.querySelectorAll("#nmModo .chip").forEach(o=>o.classList.toggle("on",o===b));
    bg.querySelector("#nDataBox").classList.toggle("hide",modo==="fixo");
  });

  const rat=ligarRateios(bg,"n");

  bg.querySelector("#nOk").onclick=async e=>{
    const btn=e.currentTarget;
    const desc=bg.querySelector("#nDesc").value.trim();
    const valorDigitado=num(bg.querySelector("#nValor").value);
    if(!desc) return toast("Informe a descrição.","e");
    if(isNaN(valorDigitado)||valorDigitado===0) return toast("Informe um valor.","e");
    const catId=bg.querySelector("#nCat").value||null;
    const contaId=bg.querySelector("#nConta").value||null;
    let valor=modo==="parcelado"?valorParcela():valorDigitado;
    if(temSinal(contaId)) valor=aplicaSinal(bg,"n",valor);
    if(valor<0 && modo!=="avista") return toast("Pagamento antecipado ou entrada: use À vista.","e");
    if(modo==="parcelado" && contaEhDebito(contaId))
      return toast("Débito não é parcelado. Escolha À vista ou outra forma de pagamento.","e");

    const {rateios,msg}=rat.ler();
    if(msg) return toast(msg,"e");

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

/* débito: saída (positivo) ou entrada (negativo); crédito: compra (positivo) ou pagamento antecipado (negativo) */
const contaEhCredito=id=>!!id && (S.cad?.todasContas||[]).find(c=>c.id===id)?.especie==="credito";
const temSinal=id=>contaEhDebito(id)||contaEhCredito(id);
const rotSinal=cred=>cred?["Na fatura, esse valor é","Compra","Pagamento antecipado"]:["No débito, esse valor é","Saída","Entrada"];
function segSinal(p,entrada,conta){
  const r=rotSinal(contaEhCredito(conta));
  return '<div class="campo'+(temSinal(conta)?"":" hide")+'" id="'+p+'Sinal" style="margin-bottom:12px"><span>'+r[0]+'</span>'+
    '<div class="seg sinal"><button type="button" data-sn="saida"'+(entrada?"":' class="on"')+'>'+r[1]+'</button>'+
    '<button type="button" data-sn="entrada"'+(entrada?' class="on"':"")+'>'+r[2]+'</button></div></div>';
}
function rotularSinal(bg,p,conta){
  const box=bg.querySelector("#"+p+"Sinal"), r=rotSinal(contaEhCredito(conta));
  box.classList.toggle("hide",!temSinal(conta));
  box.querySelector("span").textContent=r[0];
  box.querySelector('[data-sn="saida"]').textContent=r[1];
  box.querySelector('[data-sn="entrada"]').textContent=r[2];
}
function ligarSinal(bg,p){
  bg.querySelectorAll("#"+p+"Sinal [data-sn]").forEach(b=>b.onclick=()=>
    bg.querySelectorAll("#"+p+"Sinal [data-sn]").forEach(o=>o.classList.toggle("on",o===b)));
}
const aplicaSinal=(bg,p,v)=>bg.querySelector("#"+p+'Sinal [data-sn="entrada"].on')?-Math.abs(v):Math.abs(v);

/* ---------------- dividir com alguém (novo e editar) ----------------
   Chips das pessoas + uma linha "% ou R$" por pessoa escolhida. iniciais: rateios já salvos
   do lançamento (editar). ler() devolve {rateios:[{pessoa_id,percentual,valor}], msg} (msg = erro). */
const chipPessoa=(id,nome,on)=>'<button type="button" class="chip'+(on?" on":"")+'" data-p="'+id+'">'+esc(nome)+'</button>';
function htmlRateios(p){
  return '<div class="grupo" style="margin-top:18px"><span>Dividir com alguém</span></div>'+
    '<div class="chips" id="'+p+'Pessoas">'+S.cad.pessoas.map(x=>chipPessoa(x.id,x.nome)).join("")+'</div>'+
    '<div id="'+p+'Rateios"></div>';
}
function ligarRateios(bg,p,iniciais=[]){
  const C=S.cad, box=bg.querySelector("#"+p+"Pessoas"), rt=bg.querySelector("#"+p+"Rateios");
  const sel=new Map();   // pessoa_id -> {tipo, qtd (texto digitado), recebido}
  const nomeDe=pid=>(C.todasPessoas.find(x=>x.id===pid)||{}).nome||"";
  const txt=v=>String(Number(v)).replace(".",",");
  iniciais.forEach(r=>{
    sel.set(r.pessoa_id,{tipo:r.valor!=null?"valor":"percentual",qtd:txt(r.valor!=null?r.valor:r.percentual),recebido:r.recebido});
    const b=box.querySelector('[data-p="'+r.pessoa_id+'"]');
    if(b) b.classList.add("on");          // pessoa inativa com divisão salva: aparece também
    else box.insertAdjacentHTML("beforeend",chipPessoa(r.pessoa_id,nomeDe(r.pessoa_id),true));
  });
  const guarda=()=>sel.forEach((v,pid)=>{
    const tp=rt.querySelector('[data-rt="'+pid+'"][data-f="tipo"]'), q=rt.querySelector('[data-rt="'+pid+'"][data-f="qtd"]');
    if(tp){ v.tipo=tp.value; v.qtd=q.value; }
  });
  function pinta(){
    rt.innerHTML=[...sel].map(([pid,v])=>
      '<div class="rat"><span><span class="nm">'+esc(nomeDe(pid))+'</span>'+
        (v.recebido?'<span class="mt">já recebido</span>':'')+'</span>'+
      '<select class="inp un" data-rt="'+pid+'" data-f="tipo">'+
        '<option value="percentual"'+(v.tipo==="percentual"?" selected":"")+'>%</option>'+
        '<option value="valor"'+(v.tipo==="valor"?" selected":"")+'>R$</option></select>'+
      '<input class="inp qtd" data-rt="'+pid+'" data-f="qtd" inputmode="decimal" placeholder="0" value="'+esc(v.qtd||"")+'"></div>'
    ).join("");
  }
  box.querySelectorAll(".chip").forEach(b=>b.onclick=()=>{
    const pid=b.dataset.p, v=sel.get(pid);
    if(v&&v.recebido) return toast(nomeDe(pid)+" já pagou essa parte. Marque como não recebido em A receber antes de tirar.","e");
    guarda();
    b.classList.toggle("on");
    b.classList.contains("on")?sel.set(pid,{tipo:"percentual",qtd:""}):sel.delete(pid);
    pinta();
  });
  pinta();
  return {ler(){
    guarda();
    const rateios=[]; let msg=null;
    sel.forEach((v,pid)=>{
      const q=num(v.qtd);
      if(isNaN(q)||q<=0) msg="Preencha o valor da divisão de cada pessoa.";
      else if(v.tipo==="percentual"&&q>100) msg="A divisão em % vai até 100.";
      rateios.push({pessoa_id:pid,percentual:v.tipo==="percentual"?q:null,valor:v.tipo==="valor"?q:null});
    });
    return {rateios,msg};
  }};
}

/* ---------------- editar lançamento ---------------- */
export function formHTML(x){
  const C=S.cad;
  return '<label class="campo"><span>Descrição</span><input class="inp" id="fDesc" value="'+
      esc(x.descricao||"")+'"></label>'+
    '<div class="linha2"><label class="campo"><span>Valor</span><input class="inp" id="fValor" inputmode="decimal" value="'+
      (temSinal(x.conta_id)?Math.abs(x.valor):Number(x.valor)).toFixed(2).replace(".",",")+'"></label>'+
    '<label class="campo"><span>Data</span><input class="inp" type="date" id="fData" value="'+
      (x.data_compra||"")+'"></label></div>'+
    '<div class="linha2"><label class="campo"><span>Categoria</span><select class="inp" id="fCat"><option value="">—</option>'+
      C.todasCat.map(c=>'<option value="'+c.id+'"'+(c.id===x.categoria_id?" selected":"")+'>'+esc(c.nome)+'</option>').join("")+
      '</select></label>'+
    '<label class="campo"><span>Forma de pagamento</span><select class="inp" id="fConta"><option value="">—</option>'+
      C.todasContas.map(c=>'<option value="'+c.id+'"'+(c.id===x.conta_id?" selected":"")+'>'+esc(c.nome)+'</option>').join("")+
      '</select></label></div>'+
    segSinal("f",x.valor<0,x.conta_id)+
    '<div id="fDivBox" class="hide">'+htmlRateios("f")+'</div>'+
    '<div style="height:14px"></div><button class="btn" id="fOk">Salvar</button>';
}
export function formEventos(bg,x){
  ligarSinal(bg,"f");
  bg.querySelector("#fConta").addEventListener("change",ev=>rotularSinal(bg,"f",ev.target.value));
  /* divisão: carrega o que já está salvo neste lançamento. Até chegar, Salvar fica desligado;
     se não der para carregar, a seção some e o Salvar não mexe na divisão. */
  const ok=bg.querySelector("#fOk");
  let rat=null, antes=[];
  ok.disabled=true;
  sb.from("rateio").select("id,pessoa_id,percentual,valor,recebido").eq("lancamento_id",x.id).then(({data,error})=>{
    ok.disabled=false;
    if(error) return;
    antes=data||[];
    bg.querySelector("#fDivBox").classList.remove("hide");
    rat=ligarRateios(bg,"f",antes);
  });
  bg.querySelector("#fOk").onclick=async e=>{
    const btn=e.currentTarget;
    const desc=bg.querySelector("#fDesc").value.trim();
    const contaId=bg.querySelector("#fConta").value||null;
    let valor=num(bg.querySelector("#fValor").value);
    if(!desc) return toast("Informe a descrição.","e");
    if(isNaN(valor)||valor===0) return toast("Informe um valor.","e");
    if(temSinal(contaId)) valor=aplicaSinal(bg,"f",valor);
    const lidos=rat?rat.ler():null;
    if(lidos&&lidos.msg) return toast(lidos.msg,"e");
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
    if(error){ btn.disabled=false; btn.textContent="Salvar"; return erro(error); }
    const eRat=lidos?await salvarRateios(x.id,antes,lidos.rateios):null;
    btn.disabled=false; btn.textContent="Salvar";
    fechar();
    if(eRat){ toast("O lançamento foi salvo, mas a divisão não: "+(eRat.message||eRat),"e"); carregar(); return; }
    if(dados.competencia && dados.competencia!==x.competencia){
      const i=+dados.competencia.slice(5,7)-1;
      toast("Salvo. Movido para a fatura de "+MESES[i]+"/"+dados.competencia.slice(2,4)+".");
    } else toast("Salvo.");
    carregar();
  };
}

/* grava a divisão do lançamento: tira quem saiu, ajusta quem mudou e inclui quem entrou.
   Quem já pagou mantém o "recebido". Devolve o erro, se houver. */
async function salvarRateios(lid,antes,depois){
  const novo=new Map(depois.map(r=>[r.pessoa_id,r]));
  const sai=antes.filter(r=>!novo.has(r.pessoa_id)).map(r=>r.id);
  const igual=(a,b)=>(a==null&&b==null)||(a!=null&&b!=null&&Math.abs(Number(a)-Number(b))<0.005);
  const muda=antes.filter(r=>{const n=novo.get(r.pessoa_id);
    return n&&!(igual(r.percentual,n.percentual)&&igual(r.valor,n.valor));});
  const entra=depois.filter(r=>!antes.some(a=>a.pessoa_id===r.pessoa_id));
  if(sai.length){ const {error}=await sb.from("rateio").delete().in("id",sai); if(error) return error; }
  for(const r of muda){
    const n=novo.get(r.pessoa_id);
    const {error}=await sb.from("rateio").update({percentual:n.percentual,valor:n.valor}).eq("id",r.id);
    if(error) return error;
  }
  if(entra.length){
    const {error}=await sb.from("rateio").insert(entra.map(r=>({lancamento_id:lid,pessoa_id:r.pessoa_id,
      percentual:r.percentual,valor:r.valor})));
    if(error) return error;
  }
  return null;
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
    (novo||!x.recorrente?"":
      '<div class="campo" id="eEscBox" style="margin:10px 0 0"><span>Aplicar a alteração em</span>'+
      '<div class="seg sinal"><button type="button" data-esc="mes" class="on">Só este mês</button>'+
      '<button type="button" data-esc="seg">Este e os próximos</button></div></div>')+
    '<div class="mu" id="eDica" style="font-size:.76rem;margin:6px 0 0">Marcada para repetir, ela é criada sozinha '+
    'quando você abrir um mês novo.</div>'+
    '<div style="height:14px"></div><button class="btn" id="eSalvar">'+(novo?"Criar":"Salvar")+'</button>'+
    (novo?"":'<div style="height:10px"></div><button class="btn per" id="eDel">Excluir</button>'));

  /* entrada recorrente: escolher se a alteração vale só para este mês ou também para os seguintes */
  let esc_="mes";
  const escBox=bg.querySelector("#eEscBox"), dica=bg.querySelector("#eDica");
  const dicaTxt=()=>{ if(!dica) return;
    dica.textContent=esc_==="seg"&&escBox&&!escBox.classList.contains("hide")
      ?"Descrição e valor mudam neste mês e nos meses seguintes já criados. Os meses anteriores "+
       "e o \"Já recebida\" de cada mês continuam como estão."
      :"Marcada para repetir, ela é criada sozinha quando você abrir um mês novo."; };
  bg.querySelectorAll("[data-esc]").forEach(b=>b.onclick=()=>{
    esc_=b.dataset.esc;
    bg.querySelectorAll("[data-esc]").forEach(o=>o.classList.toggle("on",o===b));
    dicaTxt();
  });
  if(escBox) bg.querySelector("#eRec").addEventListener("change",e=>{
    escBox.classList.toggle("hide",!e.target.checked); dicaTxt(); });

  bg.querySelector("#eSalvar").onclick=async ev=>{
    const btn=ev.currentTarget;
    const d=bg.querySelector("#eDesc").value.trim(), v=num(bg.querySelector("#eValor").value);
    if(!d) return toast("Informe a descrição.","e");
    if(isNaN(v)) return toast("Informe um valor válido.","e");
    const rec=bg.querySelector("#eOk").checked, repete=bg.querySelector("#eRec").checked;
    const dados={descricao:d,valor:v,recorrente:repete,
      recebido:rec,data_recebimento:rec?hojeISO():null};
    const seguintes=!novo&&x.recorrente&&repete&&esc_==="seg";
    btn.disabled=true; btn.textContent="Salvando…";
    const {error}=novo?await sb.from("entrada").insert({...dados,competencia:comp()})
                      :await sb.from("entrada").update(dados).eq("id",x.id);
    let nSeg=0, e2=null;
    if(!error&&seguintes){
      // meses seguintes já criados: mesma entrada recorrente (pelo nome antigo); "recebido" fica como está
      const r=await sb.from("entrada").update({descricao:d,valor:v})
        .eq("descricao",x.descricao).eq("recorrente",true).gt("competencia",x.competencia).select("id");
      e2=r.error; nSeg=r.data?.length||0;
    }
    btn.disabled=false; btn.textContent=novo?"Criar":"Salvar";
    if(error) return erro(error);
    if(e2){ fechar(); carregar();
      return toast(e2.code==="23505"?"Este mês foi salvo, mas algum mês seguinte já tem uma entrada com esse nome. "+
        "Os meses seguintes não foram alterados.":"Este mês foi salvo, mas não deu para alterar os meses seguintes.","e"); }
    fechar(); toast(seguintes?"Salvo neste mês e em "+nSeg+" mês(es) seguinte(s).":"Salvo."); carregar();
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
    '<div class="campo" style="margin:10px 0 0"><span>Aplicar nome e valor em</span>'+
    '<div class="seg sinal"><button type="button" data-esc="mes" class="on">Só este mês</button>'+
    '<button type="button" data-esc="seg">Este e os próximos</button></div></div>'+
    '<div class="mu" id="rDica" style="font-size:.76rem;margin:6px 0 0"></div>'+
    '<div style="height:14px"></div><button class="btn" id="rOk">Salvar</button>');

  /* nome e valor: só o lançamento deste mês, ou também a conta e os meses seguintes já criados */
  let esc_="mes";
  const dica=bg.querySelector("#rDica");
  const dicaTxt=()=>{ dica.textContent=esc_==="seg"
    ?"Nome e valor mudam em "+mesRef+", nos meses seguintes já criados e nos que forem criados depois. "+
     "Os meses anteriores e o \"Pago\" de cada mês continuam como estão."
    :"Nome e valor mudam só em "+mesRef+". Os outros meses continuam com o valor de antes."; };
  dicaTxt();
  bg.querySelectorAll("[data-esc]").forEach(b=>b.onclick=()=>{
    esc_=b.dataset.esc;
    bg.querySelectorAll("[data-esc]").forEach(o=>o.classList.toggle("on",o===b));
    dicaTxt();
  });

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
    const seguintes=esc_==="seg";
    btn.disabled=true; btn.textContent="Salvando…";
    const {data,error:e2}=await sb.rpc("definir_recorrencia",{p:{
      id:rec.id,
      // "Só este mês": a conta guarda o nome e o valor de antes (vale para os meses ainda não criados)
      nome:seguintes?nome:rec.nome, valor_padrao:seguintes?valor:rec.valor_padrao,
      categoria_id:bg.querySelector("#rCat").value||null,
      conta_id:bg.querySelector("#rConta").value||null,
      dia_vencimento:bg.querySelector("#rVenc").value||null,
      mes_fim:bg.querySelector("#rFim").value?bg.querySelector("#rFim").value+"-01":null,
      parcelas_total:temPrazoAgora?parcTotal:null,
      parcela_referencia:temPrazoAgora?parcAtual:null,
      competencia_referencia:temPrazoAgora?x.competencia:null,
      ativo:bg.querySelector("#rAtivo").checked
    }});
    if(e2){ btn.disabled=false; btn.textContent="Salvar"; return erro(e2); }
    // lançamentos já criados: este mês, ou este e os seguintes. "Pago" de cada mês fica como está.
    let q=sb.from("lancamento").update({descricao:nome,valor}).eq("recorrencia_id",rec.id);
    q=seguintes?q.gte("competencia",x.competencia):q.eq("id",x.id);
    const mudouEste=nome!==x.descricao||Math.abs(valor-Number(x.valor))>=0.005;
    const r=(seguintes||mudouEste)?await q.select("id"):{data:[],error:null};
    btn.disabled=false; btn.textContent="Salvar";
    fechar(); carregar();
    if(r.error) return toast("A conta foi salva, mas não deu para alterar o nome e o valor dos meses já criados.","e");
    const n=r.data?.length||0;
    toast(seguintes?"Salvo em "+mesRef+" e em "+Math.max(n-1,0)+" mês(es) seguinte(s).":"Salvo.");
  };
}

async function excluir(p){ const {error}=await p; if(error)return erro(error);
  fechar(); toast("Excluído."); carregar(); }
