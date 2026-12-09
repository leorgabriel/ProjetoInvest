import {MESES, S} from "./estado.js";
import {$, esc, sheet, fechar} from "./util.js";
import {telaMes, sheetNovoLancamento} from "./mes.js";
import {telaAno} from "./ano.js";
import {telaGuardado} from "./guardado.js";
import {telaCadastros} from "./cadastros.js";
import {telaOF} from "./openfinance.js";
import {vazio} from "./ui.js";

const CARET='<svg class="caret" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>';
const ICO={
  inicio:svg('<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  lancamentos:svg('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
  compromissos:svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4"/>'),
  mais:svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
  ano:svg('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'),
  guardado:svg('<path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10l2.5-5h13L21 10M12 14v3"/>'),
  of:svg('<path d="M3 21h18M4 10h16M12 3l9 5H3zM6 10v8M10 10v8M14 10v8M18 10v8"/>'),
  cadastros:svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  analises:svg('<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>'),
  sair:svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>')
};
const NOMES={inicio:"Início",lancamentos:"Lançamentos",ano:"Ano",guardado:"Investimentos",
  of:"Open Finance",cadastros:"Ajustes",analises:"Análises"};
const TELAS=Object.keys(NOMES);
const SEM_MES=new Set(["cadastros","of","analises"]);   // telas em que o seletor de mês não se aplica
const GRUPOS=[["Organização",["inicio","lancamentos"]],["Controle",["ano","guardado","of"]],["Análises",["analises"]]];
const ehPC=()=>matchMedia("(min-width:1024px)").matches;

/* ---------------- menus ---------------- */
const itemLateral=t=>'<button type="button" class="lateral__item'+(t==="analises"?" so-pc":"")+'" data-t="'+t+'" title="'+NOMES[t]+'">'+
  ICO[t]+'<span class="lateral__txt">'+NOMES[t]+'</span></button>';
$("#menuLateral").innerHTML=GRUPOS.map(([g,ts])=>
  '<div class="lateral__grupo'+(g==="Análises"?" so-pc":"")+'"><span class="lateral__rotulo">'+g+'</span>'+ts.map(itemLateral).join("")+'</div>').join("");
const rodCad=document.querySelector('.lateral__rodape [data-t="cadastros"]');
rodCad.innerHTML=ICO.cadastros+'<span class="lateral__txt">Ajustes</span>';
$("#bSair").innerHTML=ICO.sair+'<span class="lateral__txt">Sair</span>';

$("#nav").innerHTML=[["inicio","Início"],["lancamentos","Lançamentos"],["compromissos","Compromissos"],["mais","Mais"]]
  .map(([t,n])=>'<button type="button" data-p="'+t+'" aria-label="'+n+'" title="'+n+'">'+ICO[t]+'</button>').join("");

document.querySelectorAll(".lateral [data-t]").forEach(b=>b.onclick=()=>abrir(b.dataset.t));
$("#nav").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{
  const p=b.dataset.p;
  if(p==="mais") sheetMais();
  else if(p==="compromissos") irCompromissos();
  else abrir(p);
});
$("#fab").onclick=()=>sheetNovoLancamento();
$("#fabTopo").onclick=()=>sheetNovoLancamento();

/* Compromissos: âncora dentro do Início (card próprio chega na Fase 4; até lá, faturas/pendências) */
async function irCompromissos(){
  await abrir("inicio");
  const alvo=$("#card-compromissos")||document.querySelector('#t-inicio [data-sec="faturas"]')||
    document.querySelector('#t-inicio [data-sec="pendencias"]');
  if(alvo) alvo.scrollIntoView({behavior:"smooth",block:"start"});
}

function sheetMais(){
  const ts=["ano","guardado","of","cadastros"];
  const bg=sheet("Mais",'<div class="lista menu-mais">'+ts.map(t=>
    '<button type="button" class="item" data-t="'+t+'">'+ICO[t]+'<span class="ct"><span class="nm">'+NOMES[t]+'</span></span></button>').join("")+
    '<button type="button" class="item er" id="maisSair">'+ICO.sair+'<span class="ct"><span class="nm">Sair</span></span></button></div>');
  bg.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>{fechar();abrir(b.dataset.t);});
  bg.querySelector("#maisSair").onclick=()=>{fechar();$("#bSair").click();};
}

/* perfil no rodapé do menu lateral */
export function mostrarUsuario(u){
  const nome=u?.user_metadata?.nome||u?.email||"";
  $("#perfilNome").textContent=nome;
  $("#perfilIni").textContent=(nome.trim()[0]||"?").toUpperCase();
  $("#perfil").title=u?.email||"";
}

/* ---------------- topo ---------------- */
export function montarMeses(){
  $("#tTitulo").textContent=NOMES[S.tela]||"";
  const label=$("#tMes");
  label.classList.toggle("hide",SEM_MES.has(S.tela));
  label.innerHTML=MESES[S.mes]+" "+S.ano+" "+CARET;
}
$("#tMes").onclick=()=>sheetMesAno();

/* folha com o seletor de mês/ano */
function sheetMesAno(){
  let anoSel=S.ano;
  const gradeHTML=ano=>MESES.map((m,i)=>
    '<button type="button" class="mesCel'+(i===S.mes&&ano===S.ano?" on":"")+'" data-m="'+i+'">'+
    m.slice(0,3)+"</button>").join("");

  const bg=sheet("Escolher mês",
    '<div class="anoSel"><button type="button" id="pAnoMenos">&#8249;</button>'+
    '<span id="pAno">'+anoSel+'</span><button type="button" id="pAnoMais">&#8250;</button></div>'+
    '<div class="gradeMeses" id="gradeMeses">'+gradeHTML(anoSel)+'</div>');

  function ligarMeses(){
    bg.querySelectorAll(".mesCel").forEach(b=>b.onclick=()=>{
      S.ano=anoSel; S.mes=+b.dataset.m;
      fechar(); montarMeses(); carregar();
    });
  }
  function atualizaAno(){
    bg.querySelector("#pAno").textContent=anoSel;
    bg.querySelector("#gradeMeses").innerHTML=gradeHTML(anoSel);
    ligarMeses();
  }
  bg.querySelector("#pAnoMenos").onclick=()=>{anoSel--;atualizaAno();};
  bg.querySelector("#pAnoMais").onclick=()=>{anoSel++;atualizaAno();};
  ligarMeses();
}

/* ---------------- roteamento por #hash ---------------- */
const telaDoHash=()=>{const h=location.hash.slice(1); return h==="mes"?"inicio":TELAS.includes(h)?h:null;};
S.tela=telaDoHash()||"inicio";
window.addEventListener("hashchange",()=>{const t=telaDoHash(); if(t&&t!==S.tela) abrir(t);});

export function abrir(t){
  if(!TELAS.includes(t)) t="inicio";
  S.tela=t;
  if(location.hash!=="#"+t) history.pushState(null,"","#"+t);
  document.querySelectorAll(".lateral [data-t]").forEach(b=>{const on=b.dataset.t===t;
    b.classList.toggle("on",on); on?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current");});
  const naPilula=["inicio","lancamentos"].includes(t)?t:"mais";
  $("#nav").querySelectorAll("[data-p]").forEach(b=>b.classList.toggle("on",b.dataset.p===naPilula));
  document.querySelectorAll(".tela").forEach(s=>s.classList.toggle("on",s.id==="t-"+t));
  montarMeses();
  window.scrollTo({top:0}); return carregar();
}

/* telas que ganham conteúdo nas próximas fases */
function telaLancamentos(){
  $("#t-lancamentos").innerHTML=vazio(ICO.lancamentos,"Lançamentos em construção",
    "A nova lista (linha do tempo, busca e agrupamento por dia) chega na Fase 5. Por enquanto os lançamentos continuam no Início.",
    {t:"Ir para o Início",id:"lancIrInicio"});
  $("#lancIrInicio").onclick=()=>abrir("inicio");
}
function telaAnalises(){
  $("#t-analises").innerHTML=ehPC()
    ? vazio(ICO.analises,"Análises","Os filtros, tabela e gráficos do painel entram aqui na Fase 7. Até lá, use o painel atual.",{t:"Abrir painel",id:"anAbrir"})
    : vazio(ICO.analises,"Disponível no computador","As análises precisam de uma tela de pelo menos 1024px de largura.");
  const b=$("#anAbrir"); if(b) b.onclick=()=>location.href="painel.html";
}

export function carregar(){
  if(S.tela==="inicio") return telaMes();
  if(S.tela==="lancamentos") return telaLancamentos();
  if(S.tela==="ano") return telaAno();
  if(S.tela==="guardado") return telaGuardado();
  if(S.tela==="cadastros") return telaCadastros();
  if(S.tela==="of") return telaOF();
  if(S.tela==="analises") return telaAnalises();
}
