/* Componentes visuais compartilhados (redesign). Devolvem HTML em string,
   no mesmo padrão do resto do app; as classes estão em css/estilo.css. */
import {esc} from "./util.js";

const SVG_SOBE='<svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>';
const SVG_DESCE='<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 9v8H9"/></svg>';

/* card(titulo, corpoHTML, {destaque, acao, rodape, id, classe})
   acao e rodape são HTML; titulo é texto */
export function card(titulo,corpo,o={}){
  const cls="card"+(o.destaque?" card--destaque":"")+(o.classe?" "+o.classe:"");
  const topo=(titulo||o.acao)?'<div class="card__topo">'+
    (titulo?'<h3 class="card__titulo">'+esc(titulo)+'</h3>':'<span></span>')+(o.acao||"")+'</div>':"";
  return '<section class="'+cls+'"'+(o.id?' id="'+esc(o.id)+'"':"")+'>'+topo+(corpo||"")+
    (o.rodape?'<div class="card__rodape">'+o.rodape+'</div>':"")+'</section>';
}

/* selo(variacao, {inverter}) — variação em fração (0.12 = +12%).
   inverter: para gastos, subir é ruim (vermelho). null/NaN/Infinity -> selo neutro "—" */
export function selo(v,o={}){
  if(v==null||!isFinite(v)) return '<span class="selo">—</span>';
  const bom=o.inverter?v<=0:v>=0;
  const pct=Math.abs(v*100).toLocaleString("pt-BR",{maximumFractionDigits:Math.abs(v)<.1?1:0});
  return '<span class="selo'+(v===0?"":bom?" selo--ok":" selo--er")+'">'+(v===0?"":v>0?SVG_SOBE:SVG_DESCE)+pct+'%</span>';
}

/* abas(id, opcoes, ativa, onTroca)
   opcoes: [{v:"cat", t:"Categorias"}] ou ["Extrato","Tipo"]. Devolve o HTML;
   chame ligarAbas(raiz, id, onTroca) depois de inserir (ou passe onTroca e use o retorno .ligar) */
export function abas(id,opcoes,ativa,onTroca){
  const ops=opcoes.map(x=>typeof x==="string"?{v:x,t:x}:x);
  const html='<div class="abas" role="tablist" id="'+esc(id)+'">'+ops.map(x=>
    '<button type="button" role="tab" data-aba="'+esc(x.v)+'" aria-selected="'+(x.v===ativa)+'"'+
    (x.v===ativa?' class="on"':'')+'>'+esc(x.t)+'</button>').join("")+'</div>';
  return {html,toString:()=>html,ligar:raiz=>ligarAbas(raiz,id,onTroca)};
}
export function ligarAbas(raiz,id,onTroca){
  const el=(raiz||document).querySelector("#"+CSS.escape(id)); if(!el) return;
  el.querySelectorAll("[data-aba]").forEach(b=>b.onclick=()=>{
    el.querySelectorAll("[data-aba]").forEach(o=>{const on=o===b;o.classList.toggle("on",on);o.setAttribute("aria-selected",on);});
    onTroca&&onTroca(b.dataset.aba);
  });
}

/* vazio(icone, titulo, texto, acao) — acao: {t:"Novo lançamento", id:"btnX"} (botão primário) */
export function vazio(icone,titulo,texto,acao){
  return '<div class="vazio"><div class="vazio__ico" aria-hidden="true">'+(icone||"∅")+'</div>'+
    '<p class="vazio__tit">'+esc(titulo)+'</p>'+(texto?'<p class="vazio__txt">'+esc(texto)+'</p>':"")+
    (acao?'<button type="button" class="btn sm btn--primario btn--auto"'+(acao.id?' id="'+esc(acao.id)+'"':"")+'>'+esc(acao.t)+'</button>':"")+
    '</div>';
}

/* skeleton: skel("valor"|"linha"|"bloco", n) */
export const skel=(tipo="linha",n=1)=>Array.from({length:n},()=>'<span class="skel skel--'+tipo+'"></span>').join("");

/* grupoPorDia(itens, campoData) -> [{dia:"2026-12-08", rotulo:"Hoje", itens:[...]}], mais recente primeiro */
const DIA_MS=864e5;
const isoLocal=d=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
export function rotuloDia(iso){
  const hoje=isoLocal(new Date()), ontem=isoLocal(new Date(Date.now()-DIA_MS));
  if(iso===hoje) return "Hoje";
  if(iso===ontem) return "Ontem";
  const d=new Date(iso+"T12:00:00");
  return d.toLocaleDateString("pt-BR",{weekday:"short",day:"numeric",month:"long"}).replace(".","");
}
export function grupoPorDia(itens,campoData="data"){
  const m=new Map();
  for(const x of itens){const dia=String(x[campoData]||"").slice(0,10)||"sem-data";
    if(!m.has(dia))m.set(dia,[]); m.get(dia).push(x);}
  return [...m.keys()].sort((a,b)=>b.localeCompare(a))
    .map(dia=>({dia,rotulo:dia==="sem-data"?"Sem data":rotuloDia(dia),itens:m.get(dia)}));
}
