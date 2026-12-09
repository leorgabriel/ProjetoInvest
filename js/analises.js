/* Tela Análises (só ≥1024px): o antigo painel.html dentro do app, com a mesma sessão.
   Reaproveita js/painel/* (filtros, visão, fluxo, patrimônio, pessoas, tabela, exportar). */
import {$, esc, erro} from "./util.js";
import {S} from "./estado.js";
import {abas, vazio} from "./ui.js";
import {carregar as carregarDados} from "./painel/dados.js";
import {montarFiltros, limparX} from "./painel/filtros.js";
import {limparGraficos} from "./painel/graficos.js";
import {SECOES} from "./painel/secoes.js";

const CHAVE="analisesSecao";
const ehPC=()=>matchMedia("(min-width:1024px)").matches;
let D=null, geracao=0;
let secao=(()=>{ try{ const s=localStorage.getItem(CHAVE); return SECOES[s]?s:"visao"; }catch{ return "visao"; } })();

const ICONE='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>';

/* se a janela encolher estando aqui, troca pelo aviso (e volta ao crescer) */
matchMedia("(min-width:1024px)").addEventListener("change",()=>{ if(S.tela==="analises") telaAnalises(); });

export async function telaAnalises(){
  const g=++geracao, alvo=$("#t-analises");
  limparGraficos();
  if(!ehPC()){
    alvo.innerHTML='<div class="card">'+vazio(ICONE,"Disponível no computador",
      "As análises (filtros, gráficos e tabela completa) precisam de uma tela com pelo menos 1024 px de largura.")+'</div>';
    return;
  }
  const ab=abas("abasAn",Object.entries(SECOES).map(([v,s])=>({v,t:s.nome})),secao,s=>{
    secao=s; try{localStorage.setItem(CHAVE,s);}catch{} window.scrollTo({top:0}); renderizar();});
  alvo.innerHTML='<div class="an-topo">'+ab.html+
    '<button type="button" class="btn sm btn--ghost btn--auto" id="anAtualizar">Atualizar dados</button></div>'+
    '<div id="filtros"></div><div id="conteudo"><div class="carregando">Carregando…</div></div>';
  ab.ligar(alvo);
  $("#anAtualizar").onclick=()=>telaAnalises();

  try{ D=await carregarDados(); }
  catch(e){
    if(g!==geracao) return;
    D=null;
    $("#conteudo").innerHTML='<div class="construcao er">Não foi possível carregar os dados: '+esc(e.message||e)+'</div>';
    return erro(e);
  }
  if(g!==geracao || S.tela!=="analises") return;
  montarFiltros(D,()=>{ limparX(); renderizar(); });
  renderizar();
}

function renderizar(){
  if(!D || !$("#conteudo")) return;
  limparGraficos();
  SECOES[secao].render(D,$("#conteudo"),renderizar);
}
