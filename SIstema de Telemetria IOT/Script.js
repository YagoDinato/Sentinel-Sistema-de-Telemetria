"use strict";

/* 1. CLASSE Sensor (POO – class + constructor + método)*/
class Sensor {
  /**
   * @param {string} nome  – nome higienizado do sensor
   * @param {string} tipo  – "Temperatura" | "Pressão" | "Umidade"
   * @param {number} valor – leitura numérica
   */
  constructor(nome, tipo, valor) {
    this.id        = Date.now().toString(); // ID único baseado em timestamp
    this.nome      = nome.trim().toUpperCase();
    this.tipo      = tipo;
    this.valor     = parseFloat(valor);
    this.cadastrado = new Date().toLocaleString("pt-BR");
  }

  /**
   * Retorna "NORMAL" ou "CRÍTICO" conforme os limites industriais:
   *   Temperatura: crítico se > 50 °C
   *   Pressão:     crítico se > 100 Bar
   *   Umidade:     crítico se >= 30% e <= 80% fora da faixa (> 80% ou < 30%)
   * @returns {string}
   */
  getStatus() {
    if (this.tipo === "Temperatura" && this.valor > 50)  return "CRÍTICO";
    if (this.tipo === "Pressão"     && this.valor > 100) return "CRÍTICO";
    if (this.tipo === "Umidade"     && (this.valor > 80 || this.valor < 30)) return "CRÍTICO";
    return "NORMAL";
  }
}

/* 2. ESTADO GLOBAL */
const CHAVE_LS = "iot_sentinel_sensores"; // chave do LocalStorage

/** Array global de instâncias de Sensor — sincronizado com LocalStorage */
let sensores = [];

/** Referência do gráfico Chart.js (para destruir antes de recriar) */
let graficoBarras = null;

/** Filtro ativo no dashboard */
let filtroAtivo = "TODOS";

/* 3. PERSISTÊNCIA – LocalStorage */

/**
 * Salva o array sensores no LocalStorage como JSON.
 * Chamado toda vez que o array é modificado.
 */
const salvarLocalStorage = () => {
  localStorage.setItem(CHAVE_LS, JSON.stringify(sensores));
};

/**
 * Carrega os dados do LocalStorage e reconstrói instâncias de Sensor.
 * Garante que os métodos da classe estejam disponíveis após F5.
 */
const carregarLocalStorage = () => {
  const dados = localStorage.getItem(CHAVE_LS);
  if (!dados) return;

  const array = JSON.parse(dados);

  // Reconstrói instâncias de Sensor (POO) a partir do JSON
  sensores = array.map(obj => {
    const s = new Sensor(obj.nome, obj.tipo, obj.valor);
    s.id         = obj.id;
    s.cadastrado = obj.cadastrado;
    return s;
  });
};

/* 4. MÓDULO DE NAVEGAÇÃO*/

/**
 * Alterna entre as seções do painel.
 * @param {string} secao – "dashboard" | "cadastro" | "sensores" | "estatisticas"
 */
const navegarPara = (secao) => {
  // Remove classe ativa de todas as seções e itens de nav
  document.querySelectorAll(".secao").forEach(el => el.classList.remove("ativa"));
  document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("ativo"));

  // Ativa a seção correta
  document.getElementById(`secao-${secao}`).classList.add("ativa");
  document.querySelector(`[data-secao="${secao}"]`).classList.add("ativo");

  // Atualiza título da topbar
  const titulos = {
    dashboard:    "Dashboard",
    cadastro:     "Cadastrar Sensor",
    sensores:     "Sensores",
    estatisticas: "Estatísticas"
  };
  document.getElementById("topbar-titulo").textContent = titulos[secao];

  // Renderiza conteúdo da seção
  if (secao === "dashboard")    renderizarDashboard();
  if (secao === "sensores")     renderizarTabela();
  if (secao === "estatisticas") renderizarEstatisticas();
};

/* 5. MÓDULO DE CADASTRO*/

/**
 * Higieniza o campo nome em tempo real (keyup).
 * Remove caracteres especiais indesejados, aplica trim visual.
 */
const higienizarNome = () => {
  const input = document.getElementById("input-nome");
  // Remove caracteres que não sejam letras, números, espaços, hífens ou –
  input.value = input.value.replace(/[^a-zA-ZÀ-ÿ0-9\s\-–]/g, "");
};

/**
 * Valida o campo nome ao perder foco (onblur).
 * @returns {boolean}
 */
const validarCampoNome = () => {
  const val  = document.getElementById("input-nome").value.trim();
  const erro = document.getElementById("erro-nome");

  if (val.length === 0) {
    erro.textContent = "⚠ Nome obrigatório.";
    return false;
  }
  if (val.length < 3) {
    erro.textContent = "⚠ Nome muito curto (mínimo 3 caracteres).";
    return false;
  }
  erro.textContent = "";
  return true;
};

/**
 * Valida o campo valor ao perder foco (onblur).
 * @returns {boolean}
 */
const validarCampoValor = () => {
  const tipo  = document.getElementById("select-tipo").value;
  const val   = document.getElementById("input-valor").value.trim();
  const erro  = document.getElementById("erro-valor");
  const num   = parseFloat(val);

  if (val === "" || isNaN(num)) {
    erro.textContent = "⚠ Informe um valor numérico válido.";
    return false;
  }

  // Faixas por tipo
  if (tipo === "Temperatura" && (num < -50 || num > 500)) {
    erro.textContent = "⚠ Temperatura fora do intervalo esperado (-50 a 500 °C).";
    return false;
  }
  if (tipo === "Pressão" && (num < 0 || num > 500)) {
    erro.textContent = "⚠ Pressão fora do intervalo (0 a 500 Bar).";
    return false;
  }
  if (tipo === "Umidade" && (num < 0 || num > 100)) {
    erro.textContent = "⚠ Umidade deve estar entre 0% e 100%.";
    return false;
  }

  erro.textContent = "";
  return true;
};

/**
 * Atualiza a label de unidade e exibe as faixas de referência
 * conforme o tipo selecionado (onchange no select).
 */
const atualizarUnidade = () => {
  const tipo    = document.getElementById("select-tipo").value;
  const label   = document.getElementById("label-unidade");
  const limites = document.getElementById("limites-referencia");
  const ltexto  = document.getElementById("limite-texto");

  const unidades = { Temperatura: "(°C)", Pressão: "(Bar)", Umidade: "(%)" };
  const faixas = {
    Temperatura: "Normal: ≤ 50 °C  |  Crítico: > 50 °C  (Ex: Termopar: 450 °C)",
    Pressão:     "Normal: ≤ 100 Bar  |  Crítico: > 100 Bar  (Ex: Tubulação A2: 120 Bar)",
    Umidade:     "Normal: 30% – 80%  |  Crítico: < 30% ou > 80%  (Ex: Almoxarifado: 25%)"
  };

  if (tipo) {
    label.textContent   = unidades[tipo] || "";
    ltexto.textContent  = faixas[tipo]   || "";
    limites.classList.remove("oculto");
  } else {
    label.textContent = "";
    limites.classList.add("oculto");
  }
};

/**
 * Função principal de cadastro (onclick no botão).
 * Valida, instancia Sensor, persiste no LocalStorage.
 */
const adicionarSensor = () => {
  const inputNome  = document.getElementById("input-nome");
  const inputTipo  = document.getElementById("select-tipo");
  const inputValor = document.getElementById("input-valor");
  const feedback   = document.getElementById("form-feedback");

  const nomeOk  = validarCampoNome();
  const valorOk = validarCampoValor();

  // Valida tipo manualmente
  const erroTipo = document.getElementById("erro-tipo");
  if (!inputTipo.value) {
    erroTipo.textContent = "⚠ Selecione o tipo do sensor.";
    return;
  }
  erroTipo.textContent = "";

  if (!nomeOk || !valorOk) return;

  // Cria instância de Sensor (POO) com higienização
  const novo = new Sensor(
    inputNome.value.trim(),
    inputTipo.value,
    parseFloat(inputValor.value)
  );

  sensores.push(novo);
  salvarLocalStorage(); // persiste no LocalStorage

  // Feedback visual
  feedback.textContent  = `✔ Sensor "${novo.nome}" cadastrado com status ${novo.getStatus()}.`;
  feedback.className    = "form-feedback feedback-ok";
  feedback.classList.remove("oculto");

  setTimeout(() => feedback.classList.add("oculto"), 3000);

  limparFormulario();
  atualizarSidebarStats();
  atualizarTopbarAlertas();
};

/** Limpa todos os campos do formulário. */
const limparFormulario = () => {
  document.getElementById("input-nome").value  = "";
  document.getElementById("select-tipo").value = "";
  document.getElementById("input-valor").value = "";
  document.getElementById("label-unidade").textContent = "";
  document.getElementById("limites-referencia").classList.add("oculto");
  ["erro-nome", "erro-tipo", "erro-valor"].forEach(id => {
    document.getElementById(id).textContent = "";
  });
};

/* 6. RENDERIZAÇÃO – Dashboard (cards + KPIs + gráfico)*/

const renderizarDashboard = () => {
  renderizarKPIs();
  renderizarCards();
  renderizarGrafico();
};

/** Atualiza os 4 KPI cards usando .filter() e .reduce() */
const renderizarKPIs = () => {
  const total    = sensores.length;
  const criticos = sensores.filter(s => s.getStatus() === "CRÍTICO").length;
  const normais  = total - criticos;

  // reduce: soma todos os valores e calcula média
  const soma  = sensores.reduce((acc, s) => acc + s.valor, 0);
  const media = total > 0 ? (soma / total).toFixed(1) : "—";

  document.getElementById("kpi-total").textContent    = total;
  document.getElementById("kpi-criticos").textContent = criticos;
  document.getElementById("kpi-normais").textContent  = normais;
  document.getElementById("kpi-media").textContent    = total > 0 ? media : "—";
};

/**
 * Renderiza os cards dos sensores no grid.
 * Aplica .filter() para o filtro ativo e .forEach() para montar os cards.
 */
const renderizarCards = () => {
  const grid  = document.getElementById("grid-sensores");
  const vazio = document.getElementById("estado-vazio-dash");

  // .filter(): aplica o filtro de tipo selecionado
  const lista = filtroAtivo === "TODOS"
    ? sensores
    : sensores.filter(s => s.tipo === filtroAtivo);

  // Remove cards antigos (mantém o estado vazio)
  grid.querySelectorAll(".sensor-card").forEach(el => el.remove());

  if (lista.length === 0) {
    vazio.classList.remove("oculto");
    return;
  }
  vazio.classList.add("oculto");

  // .forEach(): cria um card para cada sensor
  lista.forEach(sensor => {
    const status   = sensor.getStatus();
    const isCrit   = status === "CRÍTICO";
    const unidade  = { Temperatura: "°C", Pressão: "Bar", Umidade: "%" }[sensor.tipo] || "";
    const pct      = calcularPercentualBarra(sensor);
    const classFill = isCrit ? "fill-critico" : "fill-normal";

    const card = document.createElement("div");
    card.className    = `sensor-card${isCrit ? " critico" : ""}`;
    card.dataset.tipo = sensor.tipo;
    card.innerHTML = `
      <div class="card-topo">
        <span class="card-tipo">${sensor.tipo}</span>
        <span class="card-badge ${isCrit ? "badge-critico" : "badge-normal"}">${status}</span>
      </div>
      <div class="card-corpo">
        <div class="card-nome" title="${sensor.nome}">${sensor.nome}</div>
        <div class="card-valor-wrap">
          <span class="card-valor ${isCrit ? "critico" : "normal"}">${sensor.valor}</span>
          <span class="card-unidade">${unidade}</span>
        </div>
        <div class="card-barra-fundo">
          <div class="card-barra-fill ${classFill}" style="width:${pct}%"></div>
        </div>
      </div>
      <div class="card-rodape">
        <span class="card-data">${sensor.cadastrado}</span>
        <button class="btn-remover" onclick="removerSensor('${sensor.id}')">✕ Remover</button>
      </div>
    `;
    grid.appendChild(card);
  });
};

/**
 * Calcula o percentual do valor em relação ao máximo de referência.
 * Usado na barra de nível de cada card.
 */
const calcularPercentualBarra = (sensor) => {
  const maximos = { Temperatura: 500, Pressão: 500, Umidade: 100 };
  const max = maximos[sensor.tipo] || 100;
  return Math.min((sensor.valor / max) * 100, 100);
};

/* 7. CHART.JS – Gráfico de barras comparativo */

const renderizarGrafico = () => {
  const container = document.getElementById("grafico-container");

  if (sensores.length === 0) {
    container.style.display = "none";
    return;
  }
  container.style.display = "flex";

  const ctx = document.getElementById("grafico-barras").getContext("2d");

  // Destrói instância anterior para evitar sobreposição
  if (graficoBarras) {
    graficoBarras.destroy();
    graficoBarras = null;
  }

  // Dados para o gráfico
  const labels = sensores.map(s => s.nome.length > 16 ? s.nome.slice(0, 16) + "…" : s.nome);
  const valores = sensores.map(s => s.valor);
  const cores   = sensores.map(s =>
    s.getStatus() === "CRÍTICO" ? "rgba(255,23,68,0.85)" : "rgba(0,230,118,0.85)"
  );
  const bordas = sensores.map(s =>
    s.getStatus() === "CRÍTICO" ? "#ff1744" : "#00e676"
  );

  graficoBarras = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Valor Medido",
        data: valores,
        backgroundColor: cores,
        borderColor: bordas,
        borderWidth: 1,
        borderRadius: 2,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#111720",
          borderColor: "#253550",
          borderWidth: 1,
          titleColor: "#b8cce0",
          bodyColor: "#e8f0f8",
          callbacks: {
            label: (ctx) => {
              const s = sensores[ctx.dataIndex];
              const u = { Temperatura: "°C", Pressão: "Bar", Umidade: "%" }[s.tipo] || "";
              return ` ${ctx.raw} ${u} – ${s.getStatus()}`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            color: "#3d5468",
            font: { family: "Courier New, monospace", size: 11 },
            maxRotation: 35
          },
          grid: { color: "#1c2636" }
        },
        y: {
          ticks: { color: "#3d5468", font: { family: "Courier New, monospace", size: 11 } },
          grid: { color: "#1c2636" }
        }
      }
    }
  });
};

/* 8. FILTRO DE CARDS*/

/**
 * Aplica filtro por tipo no grid de cards.
 * @param {string} tipo – "TODOS" | "Temperatura" | "Pressão" | "Umidade"
 */
const filtrarCards = (tipo) => {
  filtroAtivo = tipo;

  // Atualiza botões de filtro
  document.querySelectorAll(".btn-filtro").forEach(btn => {
    btn.classList.toggle("ativo", btn.textContent.trim() === tipo || (tipo === "TODOS" && btn.textContent.trim() === "Todos"));
  });

  renderizarCards();
};

/*9. REMOÇÃO DE SENSOR */

/**
 * Remove um sensor pelo ID usando .filter().
 * @param {string} id
 */
const removerSensor = (id) => {
  sensores = sensores.filter(s => s.id !== id);
  salvarLocalStorage();
  renderizarDashboard();
  atualizarSidebarStats();
  atualizarTopbarAlertas();
};

/** Confirma e limpa todos os sensores. */
const confirmarLimparTodos = () => {
  if (sensores.length === 0) return;
  if (!confirm("Deseja remover TODOS os sensores? Esta ação não pode ser desfeita.")) return;
  sensores = [];
  salvarLocalStorage();
  renderizarTabela();
  atualizarSidebarStats();
  atualizarTopbarAlertas();
};

/*10. TABELA COMPLETA DE SENSORES */

/** Renderiza todos os sensores em uma tabela usando .forEach() */
const renderizarTabela = () => {
  const tabela = document.getElementById("tabela-sensores");
  const tbody  = document.getElementById("tabela-corpo");
  const vazio  = document.getElementById("estado-vazio-tabela");

  if (sensores.length === 0) {
    tabela.classList.add("oculto");
    vazio.classList.remove("oculto");
    return;
  }

  tabela.classList.remove("oculto");
  vazio.classList.add("oculto");
  tbody.innerHTML = "";

  const unidades = { Temperatura: "°C", Pressão: "Bar", Umidade: "%" };

  // .forEach(): linha por sensor
  sensores.forEach((sensor, idx) => {
    const status  = sensor.getStatus();
    const isCrit  = status === "CRÍTICO";
    const unidade = unidades[sensor.tipo] || "";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td>${sensor.nome}</td>
      <td>${sensor.tipo}</td>
      <td class="${isCrit ? "critico-row" : ""}">${sensor.valor} ${unidade}</td>
      <td class="${isCrit ? "critico-row" : ""}">${status}</td>
      <td>${sensor.cadastrado}</td>
      <td>
        <button class="btn-remover" onclick="removerSensorTabela('${sensor.id}')">✕</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
};

/** Remove sensor direto pela tabela e re-renderiza. */
const removerSensorTabela = (id) => {
  sensores = sensores.filter(s => s.id !== id);
  salvarLocalStorage();
  renderizarTabela();
  atualizarSidebarStats();
  atualizarTopbarAlertas();
};

/*11. ESTATÍSTICAS (filter + reduce por categoria)*/

const renderizarEstatisticas = () => {
  const grid       = document.getElementById("stats-grid");
  const reduceWrap = document.getElementById("stats-reduce-wrap");

  grid.innerHTML = "";

  if (sensores.length === 0) {
    reduceWrap.classList.add("oculto");
    grid.innerHTML = `
      <div class="estado-vazio">
        <span class="vazio-icone">▤</span>
        <p>Cadastre sensores para ver as estatísticas.</p>
      </div>`;
    return;
  }

  const tipos = ["Temperatura", "Pressão", "Umidade"];

  tipos.forEach(tipo => {
    // .filter(): sensores do tipo atual
    const grupo = sensores.filter(s => s.tipo === tipo);
    if (grupo.length === 0) return;

    // .reduce(): soma dos valores do grupo
    const soma   = grupo.reduce((acc, s) => acc + s.valor, 0);
    const media  = (soma / grupo.length).toFixed(2);
    const criticos = grupo.filter(s => s.getStatus() === "CRÍTICO").length;
    const normais  = grupo.length - criticos;

    const unidade = { Temperatura: "°C", Pressão: "Bar", Umidade: "%" }[tipo];

    const card = document.createElement("div");
    card.className = "stats-card";
    card.innerHTML = `
      <div class="stats-tipo">${tipo}</div>
      <div class="stats-linha">
        <span class="stats-chave">Qtd. sensores</span>
        <span class="stats-vl">${grupo.length}</span>
      </div>
      <div class="stats-linha">
        <span class="stats-chave">Média</span>
        <span class="stats-vl">${media} ${unidade}</span>
      </div>
      <div class="stats-linha">
        <span class="stats-chave">Soma total</span>
        <span class="stats-vl">${soma.toFixed(2)} ${unidade}</span>
      </div>
      <div class="stats-linha">
        <span class="stats-chave">Críticos</span>
        <span class="stats-vl critico-stat">${criticos}</span>
      </div>
      <div class="stats-linha">
        <span class="stats-chave">Normais</span>
        <span class="stats-vl normal-stat">${normais}</span>
      </div>
    `;
    grid.appendChild(card);
  });

  // Consolidado geral via .reduce()
  const somaGeral   = sensores.reduce((acc, s) => acc + s.valor, 0);
  const mediaGeral  = (somaGeral / sensores.length).toFixed(2);
  const criticosGeral = sensores.filter(s => s.getStatus() === "CRÍTICO").length;
  const normaisGeral  = sensores.length - criticosGeral;

  document.getElementById("reduce-soma").textContent     = somaGeral.toFixed(2);
  document.getElementById("reduce-media").textContent    = mediaGeral;
  document.getElementById("reduce-criticos").textContent = criticosGeral;
  document.getElementById("reduce-normais").textContent  = normaisGeral;

  reduceWrap.classList.remove("oculto");
};

/*12. SIDEBAR E TOPBAR – atualizações de estado*/

const atualizarSidebarStats = () => {
  const total    = sensores.length;
  const criticos = sensores.filter(s => s.getStatus() === "CRÍTICO").length;

  document.getElementById("sidebar-total-sensores").textContent =
    `${total} sensor${total !== 1 ? "es" : ""}`;
  document.getElementById("sidebar-total-criticos").textContent =
    `${criticos} crítico${criticos !== 1 ? "s" : ""}`;
};

const atualizarTopbarAlertas = () => {
  const criticos = sensores.filter(s => s.getStatus() === "CRÍTICO");
  const wrap     = document.getElementById("topbar-alertas");
  const texto    = document.getElementById("topbar-alertas-texto");

  if (criticos.length > 0) {
    texto.textContent = `${criticos.length} ALERTA${criticos.length > 1 ? "S" : ""} CRÍTICO${criticos.length > 1 ? "S" : ""}`;
    wrap.classList.remove("oculto");
  } else {
    wrap.classList.add("oculto");
  }
};

/* 13. RELÓGIO DA TOPBAR */

const iniciarRelogio = () => {
  const pad = (n) => String(n).padStart(2, "0");

  const atualizar = () => {
    const agora = new Date();
    document.getElementById("topbar-hora").textContent =
      `${pad(agora.getHours())}:${pad(agora.getMinutes())}:${pad(agora.getSeconds())} · ${agora.toLocaleDateString("pt-BR")}`;
  };

  atualizar();
  setInterval(atualizar, 1000);
};

/*14. INICIALIZAÇÃO*/

const init = () => {
  carregarLocalStorage();   // restaura dados do LocalStorage
  iniciarRelogio();          // relógio em tempo real
  atualizarSidebarStats();   // stats na sidebar
  atualizarTopbarAlertas();  // alertas na topbar
  renderizarDashboard();     // tela inicial
};

// Executa ao carregar a página
document.addEventListener("DOMContentLoaded", init);