import { createClient } from "jsr:@supabase/supabase-js@2";

// Unico usuario autorizado (sandbox Open Finance).
const DONO = "84591a7c-ebfc-4330-9d74-c09301009d11";
const API = "https://api.pluggy.ai";
const CORTE_DEBITO = "2026-11-01";
const CORTE_DEBITO_ISO = "2026-11-01T00:00:00-03:00";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// Cartão: competência = fatura prevista (mês de vencimento, billForecastDate) - 1 mês,
// a mesma convenção do app (fatura que vence em dezembro = novembro).
function competencia(t: any): string | null {
  const f = t.creditCardMetadata?.billForecastDate;
  if (!/^\d{4}-\d{2}$/.test(f || "")) return null;
  const [a, m] = f.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.toISOString().slice(0, 10);
}
// Compra em moeda estrangeira: amount vem na moeda original; usa o valor em reais.
const valorBRL = (t: any) =>
  (t.currencyCode && t.currencyCode !== "BRL" && t.amountInAccountCurrency != null)
    ? t.amountInAccountCurrency : t.amount;
function dataBancariaBR(t: any): string | null {
  if (!t.date) return null;
  const raw = String(t.date);
  if (!raw.includes("T")) return raw.slice(0, 10);
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(raw));
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  return p.year && p.month && p.day ? `${p.year}-${p.month}-${p.day}` : raw.slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);
  const body = await req.json().catch(() => ({}));
  const action = body?.action;

  const url = Deno.env.get("SUPABASE_URL")!;
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: eu } = await service.auth.getUser(token);
  if (eu || !u?.user || u.user.id !== DONO) return json({ erro: "proibido" }, 403);

  const cid = Deno.env.get("PLUGGY_CLIENT_ID"), sec = Deno.env.get("PLUGGY_CLIENT_SECRET"),
        item = Deno.env.get("PLUGGY_ITEM_ID");
  if (!cid || !sec || !item) return json({ erro: "secrets da Pluggy ausentes" }, 500);

  try {
    const a = await fetch(API + "/auth", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: cid, clientSecret: sec }) });
    if (!a.ok) return json({ erro: "auth Pluggy falhou (" + a.status + ")" }, 502);
    const { apiKey } = await a.json();
    const H = { "X-API-KEY": apiKey };

    const ac = await fetch(API + "/accounts?itemId=" + encodeURIComponent(item), { headers: H });
    if (!ac.ok) return json({ erro: "contas Pluggy falhou (" + ac.status + ")" }, 502);
    const contas = (await ac.json()).results || [];

    if (action === "debit_accounts") {
      return json({ contas: contas.filter((c: any) => c.type === "BANK").map((c: any) => ({
        id: c.id, nome: c.name, tipo: c.type,
        saldo: c.balance == null ? null : Number(c.balance),
        moeda: c.currencyCode || c.currency || null,
      })) });
    }

    if (action === "sync_debit") {
      // PATCH triggers a fresh collection with the institution before balances/transactions are read.
      // The API may return 409 while Pluggy is refreshing; in that case, keep using the last successful snapshot.
      let refreshStatus = "skipped";
      const refresh = await fetch(API + "/items/" + encodeURIComponent(item), {
        method: "PATCH",
        headers: { ...H, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (refresh.ok) {
        refreshStatus = "triggered";
        const refreshData = await refresh.json().catch(() => ({}));
        if (refreshData?.executionStatus === "SUCCESS" || refreshData?.status === "UPDATED") refreshStatus = "success";
      } else if (refresh.status === 400) {
        const refreshError = await refresh.json().catch(() => ({}));
        if (refreshError?.codeDescription === "MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED") {
          // MeuPluggy proxy items are refreshed by the original personal service, not by PATCH.
          // Continue reading the latest snapshot already available in the proxy.
          refreshStatus = "proxy_auto_sync";
        } else {
          return json({ erro: "atualização da conta Pluggy falhou (400): " +
            (refreshError?.message || "erro desconhecido") }, 502);
        }
      } else if (refresh.status !== 409) {
        return json({ erro: "atualização da conta Pluggy falhou (" + refresh.status + "): " +
          (await refresh.text()).slice(0, 300) }, 502);
      } else {
        refreshStatus = "already_updating";
      }

      // Give a triggered refresh time to finish collecting current account data.
      if (refreshStatus === "triggered") {
        for (let tentativa = 0; tentativa < 8; tentativa++) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const itemStatusResponse = await fetch(API + "/items/" + encodeURIComponent(item), { headers: H });
          if (!itemStatusResponse.ok) break;
          const itemStatus = await itemStatusResponse.json();
          if (itemStatus.executionStatus === "SUCCESS" || itemStatus.status === "UPDATED") {
            refreshStatus = "success";
            break;
          }
          if (["INVALID_CREDENTIALS", "LOGIN_ERROR", "USER_INPUT_REQUIRED", "PARTIAL_SUCCESS"].includes(itemStatus.executionStatus)) {
            refreshStatus = String(itemStatus.executionStatus);
            break;
          }
        }
      }

      if (refreshStatus === "INVALID_CREDENTIALS" || refreshStatus === "LOGIN_ERROR" || refreshStatus === "USER_INPUT_REQUIRED") {
        return json({ erro: "A Pluggy precisa atualizar o acesso à conta bancária: " + refreshStatus + ". Abra a atualização da conexão na Pluggy antes de sincronizar novamente." }, 409);
      }

      const acAtualizada = await fetch(API + "/accounts?itemId=" + encodeURIComponent(item), { headers: H });
      if (!acAtualizada.ok) return json({ erro: "contas Pluggy falhou (" + acAtualizada.status + ")" }, 502);
      const contasAtualizadas = (await acAtualizada.json()).results || [];

      const { data: mapas, error: erroMapas } = await service.from("pluggy_debito_conta")
        .select("pluggy_account_id,pluggy_account_name,conta_id,saldo_base,ativado_em,sincronizado_em")
        .eq("user_id", DONO);
      if (erroMapas) return json({ erro: erroMapas.message }, 500);
      if (!mapas?.length) return json({ ok: true, contas: 0, transacoes: 0, refreshStatus });

      const porId = new Map(contasAtualizadas.map((c: any) => [String(c.id), c]));
      const selecionadas: any[] = [];
      for (const mapa of mapas) {
        const contaPluggy: any = porId.get(String(mapa.pluggy_account_id));
        if (!contaPluggy || contaPluggy.type !== "BANK")
          return json({ erro: "Uma conta mapeada não está mais disponível como conta bancária na Pluggy. Revise o mapeamento." }, 409);
        const saldo = contaPluggy.balance;
        if (saldo == null || !Number.isFinite(Number(saldo)))
          return json({ erro: "A Pluggy não retornou saldo confiável para " + (contaPluggy.name || "uma conta mapeada") + ". Nenhum saldo foi substituído." }, 422);
        const moeda = contaPluggy.currencyCode || contaPluggy.currency || null;
        if (moeda && moeda !== "BRL")
          return json({ erro: "A conta " + (contaPluggy.name || "mapeada") + " está em " + moeda + ". O caixa do app só pode substituir saldos em BRL." }, 422);
        const { data: contaInterna, error: erroConta } = await service.from("conta_pagamento")
          .select("id,especie").eq("id", mapa.conta_id).maybeSingle();
        if (erroConta) return json({ erro: erroConta.message }, 500);
        if (!contaInterna || contaInterna.especie !== "debito")
          return json({ erro: "O mapeamento precisa apontar para uma conta interna de espécie Débito." }, 409);
        selecionadas.push({ mapa, contaPluggy, saldo: Number(saldo) });
      }

      // Snapshot age: for MeuPluggy proxy items this is the only signal of how fresh the data is.
      let itemAtualizadoEm: string | null = null;
      const itemInfo = await fetch(API + "/items/" + encodeURIComponent(item), { headers: H });
      if (itemInfo.ok) {
        const it = await itemInfo.json().catch(() => ({}));
        itemAtualizadoEm = it?.lastUpdatedAt || it?.updatedAt || null;
      }

      const agora = new Date();
      const isoAgora = agora.toISOString();
      let total = 0;
      for (const { mapa, contaPluggy, saldo } of selecionadas) {
        const moeda = contaPluggy.currencyCode || contaPluggy.currency || null;
        const ativadoEm = CORTE_DEBITO_ISO;
        const saldoBase = mapa.saldo_base == null ? saldo : mapa.saldo_base;
        const { error: erroSnapshot } = await service.from("pluggy_debito_conta").update({
          pluggy_account_name: contaPluggy.name || mapa.pluggy_account_name,
          saldo_base: saldoBase,
          saldo_atual: saldo,
          moeda,
          saldo_atualizado_em: isoAgora,
          atualizado_em: isoAgora,
        }).eq("user_id", DONO).eq("pluggy_account_id", mapa.pluggy_account_id);
        if (erroSnapshot) return json({ erro: erroSnapshot.message }, 500);

        // Always re-read by transaction date since the cutover: pending items that settle or change
        // amount get refreshed, and the upsert keeps it idempotent. Start one day early to cover
        // UTC vs. BRT boundaries; rows are filtered by the BRT date below.
        const desde = "2026-10-31";
        const filtroNovo = "&dateFrom=" + desde;
        const vistos = new Set<string>();
        let prox: string | null = API + "/v2/transactions?accountId=" +
          encodeURIComponent(contaPluggy.id) + filtroNovo;
        let paginas = 0;
        while (prox && paginas < 200) {
          paginas++;
          const r = await fetch(prox, { headers: H });
          if (!r.ok) return json({ erro: "transações de débito Pluggy falharam (" + r.status + "): " +
            (await r.text()).slice(0, 300) }, 502);
          const j = await r.json();
          const n = j.next ?? j.nextCursor ?? j.cursor?.next ?? null;
          const m = n ? String(n).match(/[?&]?after=([^&]+)/) : null;
          const cursor = m ? decodeURIComponent(m[1]) : n;
          prox = !cursor ? null : API + "/v2/transactions?accountId=" +
            encodeURIComponent(contaPluggy.id) + filtroNovo + "&after=" + encodeURIComponent(cursor);
          const linhas = (j.results || j.data || []).map((t: any) => ({
            user_id: DONO,
            pluggy_id: String(t.id),
            pluggy_account_id: String(contaPluggy.id),
            data: dataBancariaBR(t),
            descricao: t.description || "Movimentação bancária",
            valor: t.amount == null ? null : valorBRL(t),
            status: t.status || null,
            categoria: t.category || null,
            operation_type: t.operationType || null,
            moeda: t.currencyCode || t.accountCurrencyCode || null,
            payload: t,
            sincronizado_em: isoAgora,
          })).filter((t: any) => t.data && t.data >= CORTE_DEBITO);
          for (const l of linhas) vistos.add(l.pluggy_id);
          if (linhas.length) {
            const { error } = await service.from("pluggy_debito_transacao")
              .upsert(linhas, { onConflict: "user_id,pluggy_id" });
            if (error) return json({ erro: error.message }, 500);
            total += linhas.length;
          }
        }
        if (prox) return json({ erro: "A paginação da Pluggy excedeu o limite de segurança; sincronização incompleta." }, 502);

        // The whole window was read, so staged rows missing from it were removed by the bank.
        const { data: existentes, error: erroExist } = await service.from("pluggy_debito_transacao")
          .select("pluggy_id").eq("user_id", DONO).eq("pluggy_account_id", String(contaPluggy.id));
        if (erroExist) return json({ erro: erroExist.message }, 500);
        const removidos = (existentes || []).map((x: any) => String(x.pluggy_id)).filter((id: string) => !vistos.has(id));
        // Guard: an empty response (e.g. proxy hiccup) must not wipe the staging table.
        if (removidos.length && vistos.size) {
          const { error: erroDel } = await service.from("pluggy_debito_transacao").delete()
            .eq("user_id", DONO).in("pluggy_id", removidos);
          if (erroDel) return json({ erro: erroDel.message }, 500);
        }

        // Record the successful pass only after the full window was read.
        const { error: erroCheckpoint } = await service.from("pluggy_debito_conta").update({
          ativado_em: ativadoEm,
          sincronizado_em: isoAgora,
          atualizado_em: isoAgora,
        }).eq("user_id", DONO).eq("pluggy_account_id", mapa.pluggy_account_id);
        if (erroCheckpoint) return json({ erro: erroCheckpoint.message }, 500);
      }
      return json({ ok: true, contas: selecionadas.length, transacoes: total, refreshStatus, itemAtualizadoEm });
    }

    const desde = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    let total = 0;
    for (const c of contas) {
      // v2: paginação por cursor; segue "next" (URL ou cursor) até vir nulo.
      let prox: string | null = API + "/v2/transactions?accountId=" + encodeURIComponent(c.id) +
        "&dateFrom=" + desde;
      for (let volta = 0; prox && volta < 200; volta++) {
        const r = await fetch(prox, { headers: H });
        if (!r.ok) return json({ erro: "transacoes Pluggy falhou (" + r.status + "): " +
          (await r.text()).slice(0, 300) }, 502);
        const j = await r.json();
        const n = j.next ?? j.nextCursor ?? j.cursor?.next ?? null;
        // "next" pode vir como URL/querystring; extrai só o valor do cursor.
        const m = n ? String(n).match(/[?&]?after=([^&]+)/) : null;
        const cursor = m ? decodeURIComponent(m[1]) : n;
        prox = !cursor ? null
          : API + "/v2/transactions?accountId=" + encodeURIComponent(c.id) + "&dateFrom=" + desde +
            "&after=" + encodeURIComponent(cursor);
        const linhas = (j.results || j.data || []).map((t: any) => ({
          pluggy_id: t.id, user_id: DONO, conta_pluggy: c.id, conta_nome: c.name, conta_tipo: c.type,
          data: String(t.date).slice(0, 10), competencia: competencia(t),
          descricao: t.description, valor: valorBRL(t),
          parcela_num: t.creditCardMetadata?.installmentNumber ?? null,
          parcelas_total: t.creditCardMetadata?.totalInstallments ?? null,
          status: t.status, categoria: t.category, payload: t, sincronizado_em: new Date().toISOString(),
        }));
        if (linhas.length) {
          const { error } = await service.from("pluggy_transacao").upsert(linhas, { onConflict: "pluggy_id" });
          if (error) return json({ erro: error.message }, 500);
          total += linhas.length;
        }
      }
    }
    return json({ ok: true, contas: contas.length, transacoes: total });
  } catch (e) {
    return json({ erro: String(e) }, 500);
  }
});
