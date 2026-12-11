/**
 * Espetinho do JB — versão externa (pacote para publicar na Netlify)
 *
 * Telas: Cliente (#/cliente?mesa=N), Cozinha (#/cozinha), Garçom (#/garcom),
 * Relatórios (#/relatorios). Backend: Google Apps Script + Planilha Google
 * "Espetinho do JB - Pedidos" (abas Pedidos e Jornadas). Sem a URL do
 * Apps Script, o app roda em MODO DEMONSTRAÇÃO (localStorage, só neste
 * navegador) e avisa na tela.
 *
 * Fluxo: cliente monta o pedido na mesa -> comida vai para a cozinha,
 * bebida vai direto para o balcão do garçom (pedido só de bebidas não
 * passa pela cozinha) -> cozinha marca "Pronto — sair para o garçom" ->
 * garçom busca, junta as bebidas e leva à mesa -> cliente confirma o
 * recebimento -> conta total com Pix copia e cola -> fecha a conta.
 *
 * Delivery: tela própria (#/delivery) com os pedidos de entrega, na aba
 * "Delivery" da planilha, separada do salão. O delivery tem preço
 * próprio por item (PRECO_DELIVERY, do arquivo do colega) e o salão usa
 * o preço do cardápio (PRECO). Os relatórios somam os dois canais, por
 * dia e por mês, com os valores de cada canal separados e somados.
 */
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbw6xvL5b-fFGE0fz_KaJJsKo17rlX5JbHckfWRtFkNYnsS_SxGl-ezqaA-_SBZo87h99w/exec"; // <-- COLE AQUI A URL DO APPS SCRIPT (/exec)

/* ---------- Pix ---------- */
const PIX_CHAVE = "69.488.148/0001-13"; // CNPJ (exibição)
const PIX_CHAVE_DIGITOS = PIX_CHAVE.replace(/\D/g, ""); // só dígitos, para o BR Code
const PIX_RECEBEDOR = "GABRIEL";
const PIX_CIDADE = "ARACAJU";
const PIX_EXIBICAO = "Espetinho JB · Bairro Inácio Barbosa, Aracaju — Sergipe";

/* ---------- Cardápio (preços das fotos do cardápio enviadas por José) ---------- */
const CARDAPIO = [
  { cat: "Espetinhos", itens: [
    ["Queijo", 11.00], ["Coração", 12.00], ["Kafta", 12.00], ["Frango", 12.00],
    ["Fígado", 12.00], ["Carne bovina", 12.00], ["Linguiça apimentada", 12.00],
    ["Alcatra", 14.00], ["Contra filé", 14.00], ["Cupim", 15.00],
    ["Medalhão de frango", 15.00], ["Medalhão de carne", 15.00], ["Picanha", 18.00]
  ]},
  { cat: "Guarnições", itens: [
    ["Codorna/farofa/vinagrete", 20.00], ["Batata frita (M)", 20.00],
    ["Macaxeira", 9.00], ["Batata frita", 20.00], ["Batata frita + bacon e cheddar", 30.00]
  ]},
  { cat: "Hambúrgueres", itens: [
    ["JB Simples", 10.00], ["JB Cheddar", 20.00], ["JB Bacon", 30.00], ["JB Duplo Bacon", 39.90]
  ]},
  { cat: "Bebidas — vão direto para o balcão do garçom", tipo: "bebida", itens: [
    ["Heineken 600ml", 18.00], ["Amstel lata", 7.00], ["Refrigerante lata", 6.00],
    ["Coca 1L", 10.00], ["Guaraná 1L", 10.00], ["Jarra de suco 600ml", 14.00],
    ["Água", 3.00], ["Água com gás", 4.50]
  ]}
];
const BEBIDAS = new Set(CARDAPIO.find(c => c.tipo === "bebida").itens.map(i => i[0]));
const PRECO = {};
CARDAPIO.forEach(c => c.itens.forEach(([n, p]) => PRECO[n] = p));

/* ---------- Preços do delivery (do arquivo do colega) ----------
 * No delivery o preço é OUTRO: cada item tem preço de salão/balcão
 * (PRECO, o do cardápio) e preço de delivery (abaixo, o do CSV do
 * colega). Cada pedido usa o preço do seu canal. Atenção: no arquivo
 * do colega a Carne bovina aparece a R$ 9,00 (pedido 3) e a R$ 12,00
 * (pedido 7) — aqui ficou R$ 9,00, o valor citado como preço de
 * delivery; confirmar com José. Itens sem preço de delivery no arquivo
 * usam o preço do salão até serem confirmados. */
const PRECO_DELIVERY = {
  "Carne bovina": 9.00, "Refrigerante lata": 6.00, "JB Cheddar": 10.00,
  "Queijo": 11.00, "Coca 1L": 10.00, "Coração": 12.00, "Kafta": 12.00,
  "Codorna/farofa/vinagrete": 20.00
};
function precoDe(nome, canal) {
  if (canal === "Delivery" && PRECO_DELIVERY[nome] != null) return PRECO_DELIVERY[nome];
  return PRECO[nome];
}

/* Histórico do delivery importado do arquivo do colega (21-22/11/2026),
 * com os preços do arquivo. Serve de semente no modo demonstração. */
const DELIVERY_HISTORICO = [
  { id: "hist-3", numero: 3, cliente: "Teste do Site", dataHora: "21/11/2026 23:12:21",
    itens: [{ nome: "Carne bovina", qtd: 2, preco: 9.00 }, { nome: "Refrigerante lata", qtd: 1, preco: 6.00 }],
    total: 29.00, status: "Pago", pagamento: "", pagoEm: "21/11/2026 23:15:44", contato: "",
    observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-4", numero: 4, cliente: "Jurandy", dataHora: "21/11/2026 23:39:06",
    itens: [{ nome: "JB Cheddar", qtd: 1, preco: 10.00 }], total: 10.00, status: "Pendente",
    pagamento: "", pagoEm: "", contato: "", observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-5", numero: 5, cliente: "Matheus", dataHora: "21/11/2026 23:46:55",
    itens: [{ nome: "Queijo", qtd: 1, preco: 11.00 }, { nome: "JB Cheddar", qtd: 1, preco: 10.00 }, { nome: "Coca 1L", qtd: 1, preco: 10.00 }],
    total: 31.00, status: "Pago", pagamento: "", pagoEm: "21/11/2026 23:47:33", contato: "",
    observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-6", numero: 6, cliente: "Teste de recuperação", dataHora: "22/11/2026 00:02:36",
    itens: [{ nome: "JB Cheddar", qtd: 1, preco: 10.00 }], total: 10.00, status: "Aguardando confirmação",
    pagamento: "", pagoEm: "", contato: "", observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-7", numero: 7, cliente: "Luizão gente boa", dataHora: "22/11/2026 00:18:21",
    itens: [{ nome: "Coração", qtd: 1, preco: 12.00 }, { nome: "Kafta", qtd: 1, preco: 12.00 },
      { nome: "Carne bovina", qtd: 1, preco: 12.00 }, { nome: "Codorna/farofa/vinagrete", qtd: 1, preco: 20.00 },
      { nome: "JB Cheddar", qtd: 1, preco: 10.00 }, { nome: "Coca 1L", qtd: 1, preco: 10.00 }],
    total: 76.00, status: "Pendente", pagamento: "", pagoEm: "", contato: "",
    observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-8", numero: 8, cliente: "Gugu", dataHora: "22/11/2026 00:23:34",
    itens: [{ nome: "Coração", qtd: 1, preco: 12.00 }, { nome: "Refrigerante lata", qtd: 1, preco: 6.00 }],
    total: 18.00, status: "Pago", pagamento: "", pagoEm: "22/11/2026 00:23:57", contato: "",
    observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-9", numero: 9, cliente: "Jurandy Bastos", dataHora: "22/11/2026 00:26:03",
    itens: [{ nome: "Coração", qtd: 1, preco: 12.00 }], total: 17.00, status: "Pago",
    pagamento: "", pagoEm: "22/11/2026 00:26:52", contato: "",
    observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" },
  { id: "hist-10", numero: 10, cliente: "Rafaela Bomfim", dataHora: "22/11/2026 19:46:05",
    itens: [{ nome: "JB Cheddar", qtd: 3, preco: 10.00 }], total: 30.00, status: "Pago",
    pagamento: "", pagoEm: "22/11/2026 19:47:42", contato: "",
    observacao: "Histórico importado do arquivo do delivery (21-22/11/2026)" }
];

const STATUS = ["Novo", "Em preparo", "Pronto — sair para o garçom", "Com o garçom", "Na mesa", "Recebido", "Fechado"];
function pillClass(s) {
  return { "Novo": "novo", "Em preparo": "preparo", "Pronto — sair para o garçom": "pronto",
    "Com o garçom": "garcom", "Na mesa": "mesa", "Recebido": "recebido", "Fechado": "fechado" }[s] || "";
}
function brl(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ","); }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function isDemo() { return !APPS_SCRIPT_URL; }

/* ---------- API (Apps Script ou demonstração local) ---------- */
const DEMO_KEY = "espetinho_demo_v1";
function demoLoad() {
  try {
    const d = JSON.parse(localStorage.getItem(DEMO_KEY) || '{"pedidos":[],"seq":0,"jornada":null}');
    if (!d.delivery) d.delivery = JSON.parse(JSON.stringify(DELIVERY_HISTORICO));
    return d;
  } catch (e) { return { pedidos: [], seq: 0, jornada: null, delivery: JSON.parse(JSON.stringify(DELIVERY_HISTORICO)) }; }
}
function demoSave(d) { localStorage.setItem(DEMO_KEY, JSON.stringify(d)); }
function agoraBR() {
  return new Date().toLocaleString("pt-BR", { timeZone: "America/Fortaleza" });
}
function hojeBR() {
  return new Date().toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });
}
function demoApi(action, body) {
  const d = demoLoad();
  if (action === "submit") {
    d.seq += 1;
    const p = {
      id: "demo-" + d.seq, numero: d.seq, mesa: body.mesa, canal: "Salão",
      itens: body.itens, total: body.total, status: "Novo", observacao: body.observacao || "",
      dataHora: agoraBR(), pedidoEm: agoraBR(), prontoEm: "", entregueEm: "",
      recebidoEm: "", fechadoEm: "", pagamento: ""
    };
    d.pedidos.push(p); demoSave(d);
    return { ok: true, pedido: p };
  }
  if (action === "list") return { ok: true, pedidos: d.pedidos, jornada: d.jornada, delivery: d.delivery || [] };
  if (action === "deliveryStatus") {
    const p = (d.delivery || []).find(x => x.id === body.id);
    if (!p) return { ok: false, error: "Pedido de delivery não encontrado" };
    if (!["Pendente", "Aguardando confirmação", "Pago", "Entregue"].includes(body.status)) return { ok: false, error: "Status inválido: " + body.status };
    p.status = body.status;
    if (body.status === "Pago" && !p.pagoEm) p.pagoEm = agoraBR();
    demoSave(d); return { ok: true, pedido: p };
  }
  if (action === "status") {
    const p = d.pedidos.find(x => x.id === body.id);
    if (!p) return { ok: false, error: "Pedido não encontrado" };
    p.status = body.status;
    const h = agoraBR();
    if (body.status === "Pronto — sair para o garçom") p.prontoEm = h;
    if (body.status === "Na mesa") p.entregueEm = h;
    demoSave(d); return { ok: true, pedido: p };
  }
  if (action === "receber") {
    const p = d.pedidos.find(x => x.id === body.id);
    if (!p) return { ok: false, error: "Pedido não encontrado" };
    if (p.status !== "Na mesa") return { ok: false, error: "O pedido precisa estar na mesa para confirmar o recebimento" };
    p.status = "Recebido"; p.recebidoEm = agoraBR(); demoSave(d);
    return { ok: true, pedido: p };
  }
  if (action === "fechar") {
    const p = d.pedidos.find(x => x.id === body.id);
    if (!p) return { ok: false, error: "Pedido não encontrado" };
    if (p.status !== "Recebido") return { ok: false, error: "Confirme o recebimento antes de fechar a conta" };
    p.status = "Fechado"; p.fechadoEm = agoraBR(); p.pagamento = "Pix"; demoSave(d);
    return { ok: true, pedido: p };
  }
  if (action === "jornadaAbrir") { d.jornada = { data: hojeBR(), abertura: agoraBR(), fechamento: "" }; demoSave(d); return { ok: true, jornada: d.jornada }; }
  if (action === "jornadaFechar") {
    if (!d.jornada) return { ok: false, error: "Não há jornada aberta" };
    d.jornada.fechamento = agoraBR(); const j = d.jornada; d.jornada = null; demoSave(d);
    return { ok: true, jornada: j };
  }
  return { ok: false, error: "Ação desconhecida: " + action };
}
async function api(action, body) {
  if (isDemo()) return demoApi(action, body || {});
  const res = await fetch(APPS_SCRIPT_URL, {
    method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(Object.assign({ action: action }, body || {}))
  });
  return res.json();
}

/* ---------- Pix copia e cola (BR Code EMV, sem imagem de QR) ---------- */
function crc16(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
function campo(id, valor) { return id + String(valor.length).padStart(2, "0") + valor; }
function pixPayload(valor) {
  const gui = campo("00", "br.gov.bcb.pix") + campo("01", PIX_CHAVE_DIGITOS);
  let p = campo("00", "01") + campo("26", gui) + campo("52", "0000") + campo("53", "986")
    + campo("54", Number(valor).toFixed(2)) + campo("58", "BR")
    + campo("59", PIX_RECEBEDOR.slice(0, 25)) + campo("60", PIX_CIDADE.slice(0, 15))
    + campo("62", campo("05", "ESPETINHOJB"));
  return p + "6304" + crc16(p + "6304");
}

/* ---------- estado local (carrinho) ---------- */
function carrinhoKey(mesa) { return "espetinho_carrinho_mesa_" + mesa; }
function carrinhoGet(mesa) {
  try { return JSON.parse(localStorage.getItem(carrinhoKey(mesa)) || "{}"); } catch (e) { return {}; }
}
function carrinhoSet(mesa, c) { localStorage.setItem(carrinhoKey(mesa), JSON.stringify(c)); }
let mesaAtual = null;
let cachePedidos = [];
let cacheDelivery = [];
let cacheJornada = null;

function itensTexto(itens) {
  return itens.map(i => i.qtd + "x " + i.nome + " (" + brl(i.preco * i.qtd) + ")").join("; ");
}
function itensDaLinha(txt) {
  // "2x Picanha (R$ 36,00); 1x Refrigerante lata (R$ 6,00)" -> [{nome,qtd,preco}]
  return String(txt || "").split(";").map(s => s.trim()).filter(Boolean).map(s => {
    const m = s.match(/^(\d+)x\s+(.+?)\s*\(R\$\s*([\d.,]+)\)$/);
    if (m) { const total = parseFloat(m[3].replace(".", "").replace(",", ".")); const qtd = parseInt(m[1], 10); return { nome: m[2], qtd: qtd, preco: total / qtd }; }
    return { nome: s, qtd: 1, preco: 0 };
  });
}
function temComida(p) { return (p.itens || []).some(i => !BEBIDAS.has(i.nome)); }
function temBebida(p) { return (p.itens || []).some(i => BEBIDAS.has(i.nome)); }
function soBebida(p) { return temBebida(p) && !temComida(p); }

/* ---------- roteamento ---------- */
function rota() {
  const h = location.hash || "#/";
  const [path, query] = h.slice(2).split("?");
  const params = new URLSearchParams(query || "");
  return { path: path || "", params: params };
}
async function render() {
  const nav = document.getElementById("menu");
  const r = rota();
  nav.style.display = (r.path === "cliente" || r.path === "") ? "" : "";
  document.getElementById("aviso-demo").style.display = isDemo() ? "" : "none";
  const app = document.getElementById("app");
  try {
    if (r.path === "" ) return renderInicio(app);
    if (r.path === "cliente") return renderCliente(app, r.params);
    if (r.path === "cozinha") return renderCozinha(app);
    if (r.path === "garcom") return renderGarcom(app);
    if (r.path === "delivery") return renderDelivery(app);
    if (r.path === "relatorios") return renderRelatorios(app);
    app.innerHTML = "<h1>Página não encontrada</h1><p><a href='#/'>Voltar ao início</a></p>";
  } catch (e) {
    app.innerHTML = "<div class='card'><b>Erro:</b> " + esc(e.message || e) + "</div>";
  }
}

function renderInicio(app) {
  app.innerHTML = `
    <h1>Espetinho do JB</h1>
    <p class="sub">Sabor, boa companhia e o melhor espetinho! · Bairro Inácio Barbosa, Aracaju — Sergipe</p>
    <div class="card">
      <h2>Como funciona</h2>
      <p>1 · O cliente escaneia o QR Code da mesa e monta o pedido no celular.<br>
      2 · A comida vai para a <b>Cozinha</b>; a bebida vai direto para o <b>balcão do Garçom</b>.<br>
      3 · A cozinha marca <b>“Pronto — sair para o garçom”</b>; o garçom busca, junta as bebidas e leva à mesa.<br>
      4 · O cliente confirma o recebimento e fecha a conta pagando via <b>Pix</b>.<br>
      O <b>Delivery</b> tem preço próprio por item e fica numa aba separada da planilha; os relatórios somam salão + delivery.</p>
    </div>
    <div class="card">
      <h2>Acessos</h2>
      <p><a class="btn" href="#/cliente">Cliente — fazer pedido</a></p>
      <p><a class="btn" href="#/cozinha">Cozinha</a> &nbsp; <a class="btn" href="#/garcom">Garçom</a> &nbsp; <a class="btn" href="#/delivery">Delivery</a> &nbsp; <a class="btn" href="#/relatorios">Relatórios</a></p>
      <p class="qr-mesa">QR Code por mesa: cada mesa (1 a 10) abre o link <code>#/cliente?mesa=N</code> com a mesa já selecionada.</p>
    </div>`;
  document.getElementById("topo-info").textContent = isDemo() ? "Modo demonstração" : "Ligado à planilha";
}

/* ---------- Cliente ---------- */
function renderCliente(app, params) {
  const mesaParam = params.get("mesa");
  if (!mesaParam) {
    let botoes = "";
    for (let m = 1; m <= 10; m++) botoes += `<button class="mesa" onclick="location.hash='#/cliente?mesa=${m}'">Mesa ${m}<span class="livre">tocar para pedir</span></button>`;
    app.innerHTML = `<h1>Qual é a sua mesa?</h1><p class="sub">Toque na sua mesa para ver o cardápio e montar o pedido.</p><div class="mesas">${botoes}</div>`;
    return;
  }
  mesaAtual = parseInt(mesaParam, 10);
  const cart = carrinhoGet(mesaAtual);
  let html = `<h1>Mesa ${mesaAtual}</h1><p class="sub">Monte o seu pedido. A bebida vai direto para o balcão do garçom.</p>`;
  CARDAPIO.forEach(grupo => {
    html += `<div class="categoria"><h2>${esc(grupo.cat)}</h2>`;
    grupo.itens.forEach(([nome, preco]) => {
      const q = cart[nome] || 0;
      html += `<div class="item"><span><span class="nome">${esc(nome)}</span><br><span class="preco">${brl(preco)}</span></span>
        <span class="qtd"><button class="btn-peq btn-cinza" onclick="mudaQtd(${mesaAtual},'${esc(nome)}',-1)">−</button>
        <b>${q}</b>
        <button class="btn-peq btn" onclick="mudaQtd(${mesaAtual},'${esc(nome)}',1)">+</button></span></div>`;
    });
    html += `</div>`;
  });
  const itens = Object.keys(cart).filter(n => cart[n] > 0).map(n => ({ nome: n, qtd: cart[n], preco: PRECO[n] }));
  const total = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  html += `<div class="card"><h2>Seu pedido</h2>`;
  if (!itens.length) html += `<p class="sub">Nenhum item ainda. Toque em + no cardápio.</p>`;
  else {
    html += itens.map(i => `<div class="item"><span>${i.qtd}x ${esc(i.nome)}</span><span class="preco">${brl(i.preco * i.qtd)}</span></div>`).join("");
    html += `<p class="total">Total: ${brl(total)}</p>
      <label>Observação (opcional)<input id="obs" placeholder="Ex.: sem cebola, ponto da carne…"></label>
      <p><button class="btn btn-verde" onclick="enviarPedido(${mesaAtual})">Enviar pedido para a cozinha</button>
      <button class="btn-cinza" onclick="limparCarrinho(${mesaAtual})">Limpar</button></p>`;
  }
  html += `</div><div class="card"><h2>Meu pedido nesta mesa</h2><div id="meus-pedidos">Carregando…</div>
    <p><button class="btn-cinza" onclick="carregarMeusPedidos(${mesaAtual})">Atualizar</button></p></div>
    <p><a href="#/cliente">← trocar de mesa</a></p>`;
  app.innerHTML = html;
  carregarMeusPedidos(mesaAtual);
}
window.mudaQtd = function (mesa, nome, delta) {
  const c = carrinhoGet(mesa);
  c[nome] = Math.max(0, (c[nome] || 0) + delta);
  if (!c[nome]) delete c[nome];
  carrinhoSet(mesa, c);
  render();
};
window.limparCarrinho = function (mesa) { carrinhoSet(mesa, {}); render(); };
window.enviarPedido = async function (mesa) {
  const cart = carrinhoGet(mesa);
  const itens = Object.keys(cart).filter(n => cart[n] > 0).map(n => ({ nome: n, qtd: cart[n], preco: PRECO[n] }));
  if (!itens.length) return alert("Escolha ao menos um item.");
  const total = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const obs = (document.getElementById("obs") || {}).value || "";
  const r = await api("submit", { mesa: mesa, itens: itens, total: total, observacao: obs });
  if (!r.ok) return alert("Erro: " + r.error);
  carrinhoSet(mesa, {});
  alert("Pedido nº " + r.pedido.numero + " enviado! " + (soBebida(r.pedido) ? "Só bebidas: vai direto para o balcão do garçom." : "A cozinha já recebeu."));
  render();
};
async function carregarMeusPedidos(mesa) {
  const el = document.getElementById("meus-pedidos");
  if (!el) return;
  const r = await api("list", {});
  if (!r.ok) { el.innerHTML = "Erro: " + esc(r.error); return; }
  const abertos = (r.pedidos || []).filter(p => p.mesa == mesa && p.status !== "Fechado");
  if (!abertos.length) { el.innerHTML = "<p class='sub'>Nenhum pedido aberto nesta mesa.</p>"; return; }
  el.innerHTML = abertos.map(p => {
    const itens = (p.itens || []).map(i => i.qtd + "x " + esc(i.nome)).join(", ");
    let acoes = "";
    if (p.status === "Na mesa") acoes = `<button class="btn btn-verde" onclick="confirmarRecebimento('${p.id}')">Confirmar recebimento</button>`;
    else if (p.status === "Recebido") acoes = `<button class="btn" onclick="mostrarConta('${p.id}')">Ver conta e pagar com Pix</button>`;
    return `<div class="card"><b>Pedido nº ${p.numero}</b> · <span class="pill ${pillClass(p.status)}">${esc(p.status)}</span><br>
      ${itens}<br><b>Total: ${brl(p.total)}</b><br>${acoes}<div id="conta-${p.id}"></div></div>`;
  }).join("");
}
window.confirmarRecebimento = async function (id) {
  const r = await api("receber", { id: id });
  if (!r.ok) return alert("Erro: " + r.error);
  alert("Recebimento confirmado! Agora você pode ver a conta e pagar com Pix.");
  render();
};
window.mostrarConta = async function (id) {
  const r = await api("list", {});
  const p = (r.pedidos || []).find(x => x.id === id);
  const el = document.getElementById("conta-" + id);
  if (!p || !el) return;
  const payload = pixPayload(p.total);
  el.innerHTML = `<h3>Conta — Pedido nº ${p.numero}</h3>
    <p class="total">Total a pagar: ${brl(p.total)}</p>
    <p>Pix para ${esc(PIX_EXIBICAO)}<br>Recebedor: ${esc(PIX_RECEBEDOR)} · Chave CNPJ: ${esc(PIX_CHAVE)}</p>
    <p><b>Pix copia e cola:</b></p><div class="pix-box">${esc(payload)}</div>
    <p><button class="btn" onclick="copiarPix('${id}')">Copiar código Pix</button></p>
    <p class="sub">Depois de pagar no aplicativo do banco, toque em “Confirmar pagamento”.</p>
    <p><button class="btn btn-verde" onclick="fecharConta('${id}')">Confirmar pagamento e fechar a conta</button></p>`;
};
window.copiarPix = async function (id) {
  const box = document.querySelector("#conta-" + id + " .pix-box");
  if (!box) return;
  try { await navigator.clipboard.writeText(box.textContent); alert("Código Pix copiado!"); }
  catch (e) { alert("Copie o código da caixa acima."); }
};
window.fecharConta = async function (id) {
  const r = await api("fechar", { id: id });
  if (!r.ok) return alert("Erro: " + r.error);
  alert("Conta fechada. Obrigado e volte sempre!");
  render();
};

/* ---------- Cozinha ---------- */
async function renderCozinha(app) {
  const r = await api("list", {});
  if (!r.ok) { app.innerHTML = "Erro: " + esc(r.error); return; }
  cachePedidos = r.pedidos || [];
  const fila = cachePedidos.filter(p => temComida(p) && ["Novo", "Em preparo", "Pronto — sair para o garçom"].includes(p.status));
  let html = `<h1>Cozinha</h1><p class="sub">Pedidos com comida, por mesa. Pedidos só de bebidas vão direto para o balcão do garçom e não aparecem aqui. Atualiza sozinho a cada 30 segundos.</p>
    <p><button class="btn-cinza" onclick="render()">Atualizar agora</button></p>`;
  if (!fila.length) html += `<div class="card">Nenhum pedido na cozinha agora.</div>`;
  fila.forEach(p => {
    const comida = (p.itens || []).filter(i => !BEBIDAS.has(i.nome));
    const bebida = (p.itens || []).filter(i => BEBIDAS.has(i.nome));
    html += `<div class="card"><b>Mesa ${p.mesa}</b> · Pedido nº ${p.numero} · <span class="pill ${pillClass(p.status)}">${esc(p.status)}</span>
      <br>${comida.map(i => i.qtd + "x " + esc(i.nome)).join("<br>")}
      ${bebida.length ? `<br><span class="sub">+ bebidas (balcão do garçom): ${bebida.map(i => i.qtd + "x " + esc(i.nome)).join(", ")}</span>` : ""}
      ${p.observacao ? `<br><span class="sub">Obs.: ${esc(p.observacao)}</span>` : ""}
      <br>Pedido às ${esc(p.pedidoEm || p.dataHora || "")}
      <p>${p.status === "Novo" ? `<button class="btn" onclick="mudarStatus('${p.id}','Em preparo')">Começar preparo</button>` : ""}
      ${p.status === "Em preparo" ? `<button class="btn btn-verde" onclick="mudarStatus('${p.id}','Pronto — sair para o garçom')">Pronto — sair para o garçom</button>` : ""}
      ${p.status === "Pronto — sair para o garçom" ? `<span class="sub">Aguardando o garçom buscar.</span>` : ""}</p></div>`;
  });
  app.innerHTML = html;
}
window.mudarStatus = async function (id, status) {
  const r = await api("status", { id: id, status: status });
  if (!r.ok) return alert("Erro: " + r.error);
  render();
};

/* ---------- Garçom ---------- */
async function renderGarcom(app) {
  const r = await api("list", {});
  if (!r.ok) { app.innerHTML = "Erro: " + esc(r.error); return; }
  cachePedidos = r.pedidos || [];
  const ativos = cachePedidos.filter(p => !["Recebido", "Fechado"].includes(p.status));
  const balcao = ativos.filter(p => temBebida(p) && ["Novo", "Em preparo"].includes(p.status));
  const buscar = ativos.filter(p => p.status === "Pronto — sair para o garçom");
  const levando = ativos.filter(p => p.status === "Com o garçom");
  const naMesa = ativos.filter(p => p.status === "Na mesa");
  let sec = (titulo, lista, acao) => {
    if (!lista.length) return `<h2>${titulo}</h2><p class="sub">Nada aqui agora.</p>`;
    return `<h2>${titulo}</h2>` + lista.map(p => {
      const bebida = (p.itens || []).filter(i => BEBIDAS.has(i.nome));
      const comida = (p.itens || []).filter(i => !BEBIDAS.has(i.nome));
      return `<div class="card"><b>Mesa ${p.mesa}</b> · Pedido nº ${p.numero} · <span class="pill ${pillClass(p.status)}">${esc(p.status)}</span>
        <br>${comida.length ? "Comida: " + comida.map(i => i.qtd + "x " + esc(i.nome)).join(", ") + "<br>" : ""}
        ${bebida.length ? "Bebidas (balcão): " + bebida.map(i => i.qtd + "x " + esc(i.nome)).join(", ") : ""}
        <p>${acao ? acao(p) : ""}</p></div>`;
    }).join("");
  };
  app.innerHTML = `<h1>Garçom — Balcão</h1>
    <p class="sub">As bebidas são responsabilidade do garçom e vão direto para o balcão. Pedidos só de bebidas não passam pela cozinha. Atualiza sozinho a cada 30 segundos.</p>
    <p><button class="btn-cinza" onclick="render()">Atualizar agora</button></p>
    ${sec("Balcão — bebidas a separar", balcao, p => soBebida(p) ? `<button class="btn btn-verde" onclick="mudarStatus('${p.id}','Com o garçom')">Levar à mesa</button>` : `<span class="sub">Separar as bebidas; a comida ainda está na cozinha.</span>`)}
    ${sec("Prontos na cozinha — buscar e levar", buscar, p => `<button class="btn btn-verde" onclick="mudarStatus('${p.id}','Com o garçom')">Busquei na cozinha — levar à mesa</button>`)}
    ${sec("A caminho da mesa", levando, p => `<button class="btn btn-verde" onclick="mudarStatus('${p.id}','Na mesa')">Entregue na mesa</button>`)}
    ${sec("Na mesa — aguardando o cliente confirmar", naMesa, null)}`;
}

/* ---------- Delivery ---------- */
async function renderDelivery(app) {
  const r = await api("list", {});
  if (!r.ok) { app.innerHTML = "Erro: " + esc(r.error); return; }
  const pedidos = (r.delivery || []).slice().reverse();
  const pendentes = pedidos.filter(p => ["Pendente", "Aguardando confirmação"].includes(p.status)).length;
  let html = `<h1>Delivery</h1>
    <p class="sub">Pedidos de entrega, com cliente, status e pagamento. Os preços do delivery são os do arquivo do colega (diferentes dos do salão). Atualiza sozinho a cada 30 segundos.</p>
    <p><b>${pendentes}</b> aguardando confirmação ou pagamento · <button class="btn-cinza" onclick="render()">Atualizar agora</button></p>`;
  if (!pedidos.length) html += `<div class="card">Nenhum pedido de delivery.</div>`;
  pedidos.forEach(p => {
    const itens = (p.itens || []).map(i => i.qtd + "x " + esc(i.nome) + " (" + brl(i.preco * i.qtd) + ")").join(", ");
    let acoes = "";
    if (["Pendente", "Aguardando confirmação"].includes(p.status)) acoes = `<button class="btn btn-verde" onclick="mudarStatusDelivery('${p.id}','Pago')">Confirmar pagamento</button>`;
    else if (p.status === "Pago") acoes = `<button class="btn" onclick="mudarStatusDelivery('${p.id}','Entregue')">Marcar como entregue</button>`;
    html += `<div class="card"><b>Pedido nº ${p.numero}</b> · ${esc(p.cliente || "")} · <span class="pill ${pillClass(p.status)}">${esc(p.status)}</span>
      <br>${itens}<br><b>Total: ${brl(p.total)}</b>
      ${p.contato ? `<br>Contato/endereço: ${esc(p.contato)}` : ""}
      ${p.pagoEm ? `<br>Pago em: ${esc(p.pagoEm)}` : ""}
      <br>Pedido em: ${esc(p.dataHora || "")}
      ${p.observacao ? `<br><span class="sub">${esc(p.observacao)}</span>` : ""}
      <p>${acoes}</p></div>`;
  });
  app.innerHTML = html;
}
window.mudarStatusDelivery = async function (id, status) {
  const r = await api("deliveryStatus", { id: id, status: status });
  if (!r.ok) return alert("Erro: " + r.error);
  render();
};

/* ---------- Relatórios ---------- */
async function renderRelatorios(app) {
  const r = await api("list", {});
  if (!r.ok) { app.innerHTML = "Erro: " + esc(r.error); return; }
  const pedidos = r.pedidos || [];
  const delivery = r.delivery || [];
  cachePedidos = pedidos; cacheDelivery = delivery; cacheJornada = r.jornada || null;
  const hoje = hojeBR();
  const mes = hoje.slice(3);
  const todos = pedidos.concat(delivery);
  const deHoje = todos.filter(p => (p.dataHora || "").slice(0, 10) === hoje);
  const doMes = todos.filter(p => (p.dataHora || "").slice(3) === mes);
  const salaoHoje = deHoje.filter(p => !p.cliente);
  const deliveryHoje = deHoje.filter(p => p.cliente);
  const salaoMes = doMes.filter(p => !p.cliente);
  const deliveryMes = doMes.filter(p => p.cliente);
  const soma = arr => arr.reduce((s, p) => s + Number(p.total || 0), 0);
  const vendidos = {};
  todos.forEach(p => (p.itens || []).forEach(i => { vendidos[i.nome] = (vendidos[i.nome] || 0) + i.qtd; }));
  const top = Object.entries(vendidos).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const fechadosHoje = deHoje.filter(p => p.status === "Fechado" || p.status === "Pago" || p.status === "Entregue").length;
  app.innerHTML = `
    <h1>Relatórios — salão + delivery</h1>
    <p class="sub">Vendas por dia e por mês, separadas por canal e somadas, itens mais vendidos, abertura e fechamento da jornada. Cada canal usa o seu preço: salão/balcão usa o preço do cardápio, delivery usa o preço do arquivo do colega.</p>
    <div class="card"><h2>Jornada de hoje (${esc(hoje)})</h2>
      ${cacheJornada ? `<p>Jornada aberta às ${esc(cacheJornada.abertura || "")}.</p>
        <p><button class="btn-perigo" onclick="fecharJornada()">Fechar jornada</button></p>`
        : `<p>Nenhuma jornada aberta hoje.</p><p><button class="btn btn-verde" onclick="abrirJornada()">Abrir jornada</button></p>`}
    </div>
    <div class="resumo">
      <div class="card"><div class="num">${brl(soma(salaoHoje))}</div><div>Salão hoje</div></div>
      <div class="card"><div class="num">${brl(soma(deliveryHoje))}</div><div>Delivery hoje</div></div>
      <div class="card"><div class="num">${brl(soma(deHoje))}</div><div>Total hoje</div></div>
      <div class="card"><div class="num">${deHoje.length}</div><div>Pedidos hoje</div></div>
      <div class="card"><div class="num">${fechadosHoje}</div><div>Pagos/fechados hoje</div></div>
      <div class="card"><div class="num">${brl(soma(salaoMes))}</div><div>Salão no mês</div></div>
      <div class="card"><div class="num">${brl(soma(deliveryMes))}</div><div>Delivery no mês</div></div>
      <div class="card"><div class="num">${brl(soma(doMes))}</div><div>Total no mês</div></div>
      <div class="card"><div class="num">${doMes.length}</div><div>Pedidos no mês</div></div>
    </div>
    <div class="card"><h2>Itens mais vendidos (salão + delivery)</h2>
      ${top.length ? `<table class="tabela"><tr><th>Item</th><th>Qtd.</th></tr>${top.map(([n, q]) => `<tr><td>${esc(n)}</td><td>${q}</td></tr>`).join("")}</table>` : "<p class='sub'>Ainda sem vendas registradas.</p>"}
    </div>
    <div class="card"><h2>Pedidos do salão</h2>
      <p><button class="btn" onclick="exportarCSV()">Exportar CSV (salão + delivery)</button>
      <button class="btn-cinza" onclick="render()">Atualizar</button></p>
      ${pedidos.length ? `<table class="tabela"><tr><th>Nº</th><th>Mesa</th><th>Itens</th><th>Total</th><th>Status</th><th>Data/hora</th></tr>
      ${pedidos.slice().reverse().map(p => `<tr><td>${p.numero}</td><td>${p.mesa}</td><td>${esc(itensTexto(p.itens || []))}</td><td>${brl(p.total)}</td><td>${esc(p.status)}</td><td>${esc(p.dataHora || "")}</td></tr>`).join("")}</table>` : "<p class='sub'>Ainda sem pedidos no salão.</p>"}
    </div>
    <div class="card"><h2>Pedidos do delivery</h2>
      ${delivery.length ? `<table class="tabela"><tr><th>Nº</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Status</th><th>Data/hora</th></tr>
      ${delivery.slice().reverse().map(p => `<tr><td>${p.numero}</td><td>${esc(p.cliente || "")}</td><td>${esc(itensTexto(p.itens || []))}</td><td>${brl(p.total)}</td><td>${esc(p.status)}</td><td>${esc(p.dataHora || "")}</td></tr>`).join("")}</table>` : "<p class='sub'>Ainda sem pedidos no delivery.</p>"}
    </div>`;
}
window.abrirJornada = async function () {
  const r = await api("jornadaAbrir", {});
  if (!r.ok) return alert("Erro: " + r.error);
  alert("Jornada aberta!");
  render();
};
window.fecharJornada = async function () {
  if (!confirm("Fechar a jornada de hoje? Os pedidos de hoje ficam registrados na aba Jornadas da planilha.")) return;
  const r = await api("jornadaFechar", {});
  if (!r.ok) return alert("Erro: " + r.error);
  alert("Jornada fechada!");
  render();
};
window.exportarCSV = function () {
  const linhas = [["Nº Pedido", "Canal", "Mesa/Cliente", "Itens", "Total (R$)", "Status", "Data/hora", "Pedido", "Pronto", "Entregue", "Recebido", "Fechado"]];
  cachePedidos.forEach(p => linhas.push([p.numero, "Salão", "Mesa " + p.mesa, itensTexto(p.itens || []), Number(p.total || 0).toFixed(2).replace(".", ","), p.status, p.dataHora || "", p.pedidoEm || "", p.prontoEm || "", p.entregueEm || "", p.recebidoEm || "", p.fechadoEm || ""]));
  cacheDelivery.forEach(p => linhas.push([p.numero, "Delivery", p.cliente || "", itensTexto(p.itens || []), Number(p.total || 0).toFixed(2).replace(".", ","), p.status, p.dataHora || "", p.dataHora || "", "", "", "", p.pagoEm || ""]));
  const csv = linhas.map(l => l.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = "espetinho-jb-pedidos.csv";
  a.click();
};

window.addEventListener("hashchange", render);
setInterval(() => {
  const r = rota();
  if (r.path === "cozinha" || r.path === "garcom" || r.path === "delivery") render();
}, 30000);
render();
