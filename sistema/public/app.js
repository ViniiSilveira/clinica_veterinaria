// Interface da clínica veterinária: login, painel e cadastros.
const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem("token");
let currentPage = "home";
const configs = {
  tutor: { title: "Tutores", fields: ["nome", "cpf", "email"] },
  pet: { title: "Pets", fields: ["nome", "especie", "raca", "data_nascimento", "id_tutor"] },
  agendamento: { title: "Agendamentos", fields: ["data_agendamento", "motivo", "id_pet"] },
};
const labels = {
  nome: "Nome", cpf: "CPF", email: "E-mail",
  especie: "Espécie", raca: "Raça", data_nascimento: "Data de nascimento",
  id_tutor: "Tutor responsável", id_pet: "Pet", data_agendamento: "Data e horário",
  motivo: "Motivo", tutor: "Tutor", pet: "Pet",
};
function setMessage(message, success = false) {
  $("message").textContent = message;
  $("message").className = success ? "success" : "";
}
function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}
function formatCpf(value) {
  const digits = String(value || "").replace(/\D/g, "").slice(0, 11);
  if (digits.length > 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  if (digits.length > 6) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  if (digits.length > 3) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  return digits;
}
function makeButton(text, className, action) {
  const button = node("button", text);
  button.type = "button";
  button.className = className;
  button.onclick = () => Promise.resolve(action()).catch((error) => setMessage(error.message));
  return button;
}
function logout() {
  token = null;
  sessionStorage.removeItem("token");
  $("app").hidden = true;
  $("login").hidden = false;
  $("user").textContent = "";
  $("content").replaceChildren();
  setMessage("Você saiu do sistema.", true);
}
async function api(path, method = "GET", body) {
  const response = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + (token || "") },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== "login") logout();
    throw new Error(data.erro || "Não foi possível concluir a operação.");
  }
  return data;
}
async function enter() {
  const user = await api("me");
  $("user").textContent = `${user.nome} · ${user.tipo}`;
  $("login").hidden = true;
  $("app").hidden = false;
  await show("home");
}
$("loginForm").onsubmit = async (event) => {
  event.preventDefault();
  try {
    const data = await api("login", "POST", Object.fromEntries(new FormData(event.target)));
    token = data.token;
    sessionStorage.setItem("token", token);
    event.target.reset();
    setMessage("");
    await enter();
  } catch (error) { setMessage(error.message); }
};
$("logout").onclick = logout;
document.querySelectorAll("[data-page]").forEach((button) => {
  button.onclick = () => show(button.dataset.page).catch((error) => setMessage(error.message));
});

async function show(page, search = "") {
  currentPage = page;
  setMessage("");
  document.querySelectorAll("[data-page]").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
  const content = $("content");
  content.replaceChildren();
  if (page === "home") {
    $("title").textContent = "Visão geral";
    const summary = await api("resumo");
    if (currentPage !== page) return;
    const stats = node("div"); stats.className = "stats";
    [["Tutores cadastrados", summary.tutores], ["Pets cadastrados", summary.pets], ["Próximos agendamentos", summary.agendamentos]].forEach(([label, value]) => {
      const card = node("div"); card.className = "stat-card";
      card.append(node("span", label), node("strong", value)); stats.append(card);
    });
    content.append(stats, node("p", "Bem-vindo ao sistema de gestão da clínica veterinária. Utilize o menu para cadastrar tutores, registrar pets e organizar os agendamentos."));
    const note = node("p", "Dica: cadastre primeiro o tutor, depois o pet e, por último, o agendamento."); note.className = "home-note"; content.append(note);
    return;
  }
  const config = configs[page];
  if (!config) return;
  $("title").textContent = config.title;
  const rows = await api(page + "?q=" + encodeURIComponent(search));
  if (currentPage !== page) return;
  const toolbar = node("div"); toolbar.className = "toolbar";
  const searchForm = node("form");
  const searchInput = node("input"); searchInput.placeholder = page === "tutor" ? "Buscar tutor por nome ou e-mail" : page === "pet" ? "Buscar pet, espécie ou tutor" : "Buscar por pet, tutor ou motivo";
  searchInput.value = search;
  const searchButton = node("button", "Buscar"); searchButton.className = "secondary";
  searchForm.append(searchInput, searchButton);
  searchForm.onsubmit = (event) => { event.preventDefault(); show(page, searchInput.value).catch((error) => setMessage(error.message)); };
  toolbar.append(searchForm, makeButton("+ Novo cadastro", "primary", () => form(page)));
  content.append(toolbar);
  if (!rows.length) { const empty = node("div", "Nenhum registro encontrado. Use “Novo cadastro” para começar."); empty.className = "empty"; content.append(empty); return; }
  const wrapper = node("div"); wrapper.className = "scroll";
  const table = node("table");
  const keys = Object.keys(rows[0]).filter((key) => !["id_tutor", "id_pet"].includes(key) || key === (page === "tutor" ? "id_tutor" : page === "pet" ? "id_pet" : ""));
  const thead = node("thead"), header = node("tr");
  keys.forEach((key) => header.append(node("th", labels[key] || key)));
  header.append(node("th", "Ações")); thead.append(header); table.append(thead);
  const tbody = node("tbody");
  rows.forEach((row) => {
    const tr = node("tr");
    keys.forEach((key) => tr.append(node("td", row[key] ?? "—")));
    const actions = node("td"), actionWrap = node("div"); actionWrap.className = "actions";
    actionWrap.append(makeButton("Editar", "secondary", () => form(page, row)));
    actionWrap.append(makeButton("Excluir", "danger", async () => {
      if (!confirm("Tem certeza de que deseja excluir este registro?")) return;
      await api(`${page}/${row[`id_${page}`]}`, "DELETE");
      await show(page, search);
      setMessage("Registro excluído.", true);
    }));
    actions.append(actionWrap); tr.append(actions); tbody.append(tr);
  });
  table.append(tbody); wrapper.append(table); content.append(wrapper);
}

async function form(page, row = null) {
  const content = $("content");
  content.replaceChildren();
  const card = node("div"); card.className = "form-card";
  card.append(makeButton("← Voltar", "secondary", () => show(page)));
  const title = node("h2", row ? `Editar ${page === "pet" ? "pet" : page === "tutor" ? "tutor" : "agendamento"}` : `Novo cadastro: ${configs[page].title.slice(0, -1)}`);
  const formElement = node("form"); formElement.className = "record-form";
  card.append(title, formElement); content.append(card);
  for (const field of configs[page].fields) {
    const label = node("label", labels[field]);
    let input;
    if (field === "id_tutor" || field === "id_pet") {
      input = node("select");
      const option = node("option", "Selecione..."); option.value = ""; input.append(option);
      const options = await api(field === "id_tutor" ? "tutor" : "pet");
      options.forEach((item) => {
        const text = field === "id_tutor" ? item.nome : `${item.nome}${item.especie ? " · " + item.especie : ""}`;
        const opt = node("option", text); opt.value = item[field]; input.append(opt);
      });
    } else {
      input = node("input");
      input.type = field === "email" ? "email" : field === "data_nascimento" ? "date" : field === "data_agendamento" ? "datetime-local" : "text";
      if (field === "nome") input.maxLength = 100;
      if (field === "cpf") {
        input.maxLength = 14;
        input.inputMode = "numeric";
        input.placeholder = "000.000.000-00";
        input.addEventListener("input", () => { input.value = formatCpf(input.value); });
      }
      if (field === "raca" || field === "especie") input.maxLength = 50;
      if (field === "motivo") input.maxLength = 255;
    }
    input.name = field;
    input.required = ["nome", "id_tutor", "id_pet", "data_agendamento", "motivo"].includes(field);
    input.value = field === "cpf" && row?.cpf ? formatCpf(row.cpf) : row?.[field] ?? "";
    label.append(input); formElement.append(label);
  }
  const actions = node("div"); actions.className = "form-actions";
  const save = node("button", "Salvar cadastro"); save.className = "primary"; save.type = "submit";
  actions.append(save, makeButton("Cancelar", "secondary", () => show(page)));
  formElement.append(actions);
  formElement.onsubmit = async (event) => {
    event.preventDefault();
    try {
      await api(page + (row ? "/" + row[`id_${page}`] : ""), row ? "PUT" : "POST", Object.fromEntries(new FormData(formElement)));
      await show(page);
      setMessage("Cadastro salvo com sucesso!", true);
    } catch (error) { setMessage(error.message); }
  };
}

if (token) enter().catch((error) => { logout(); setMessage(error.message); });
