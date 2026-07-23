import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";

const $ = (id) => document.getElementById(id);
const ui = {
  pdfInput: $("pdfInput"), canvas: $("pdfCanvas"), empty: $("emptyState"),
  statusTitle: $("statusTitle"), statusText: $("statusText"),
  statusDot: document.querySelector(".status-dot"), documentName: $("documentName"),
  pageCount: $("pageCount"), previousPage: $("previousPage"), nextPage: $("nextPage"),
  pageNumber: $("pageNumber"), extractButton: $("extractButton"),
  progress: $("progressOverlay"), progressTitle: $("progressTitle"),
  progressText: $("progressText"), ocrProgress: $("ocrProgress"),
  playPause: $("playPause"), stopButton: $("stopButton"),
  previousExcerpt: $("previousExcerpt"), nextExcerpt: $("nextExcerpt"),
  excerptCount: $("excerptCount"), textOutput: $("textOutput"),
  speed: $("speed"), speedValue: $("speedValue"), voiceSelect: $("voiceSelect"),
  modeBadge: $("modeBadge"), installButton: $("installButton")
};

let pdf = null;
let currentPage = 1;
let pageText = "";
let excerpts = [];
let currentExcerpt = 0;
let speaking = false;
let paused = false;
let voices = [];
let installPrompt = null;
let pageRequest = 0;

function setStatus(title, text, kind = "") {
  ui.statusTitle.textContent = title;
  ui.statusText.textContent = text;
  ui.statusDot.className = `status-dot ${kind}`;
}

function setBusy(active, title = "", text = "") {
  ui.progress.classList.toggle("hidden", !active);
  if (title) ui.progressTitle.textContent = title;
  if (text) ui.progressText.textContent = text;
}

function setControls() {
  const hasPdf = Boolean(pdf);
  const hasText = excerpts.length > 0;
  ui.previousPage.disabled = !hasPdf || currentPage <= 1;
  ui.nextPage.disabled = !hasPdf || currentPage >= (pdf?.numPages || 0);
  ui.pageNumber.disabled = !hasPdf;
  ui.extractButton.disabled = !hasPdf;
  ui.playPause.disabled = !hasText;
  ui.stopButton.disabled = !hasText;
  ui.previousExcerpt.disabled = !hasText || currentExcerpt <= 0;
  ui.nextExcerpt.disabled = !hasText || currentExcerpt >= excerpts.length - 1;
  ui.excerptCount.textContent = `Trecho ${hasText ? currentExcerpt + 1 : 0} de ${excerpts.length}`;
}

function splitText(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?;:])\s+/);
  const blocks = [];
  let block = "";
  for (const sentence of sentences) {
    if (block && block.length + sentence.length > 520) {
      blocks.push(block.trim());
      block = "";
    }
    block += `${sentence} `;
  }
  if (block.trim()) blocks.push(block.trim());
  return blocks;
}

function updateText(text, mode) {
  pageText = text.trim();
  excerpts = splitText(pageText);
  currentExcerpt = 0;
  ui.textOutput.textContent = pageText || "Nenhum texto foi reconhecido nesta página.";
  ui.modeBadge.textContent = mode;
  setControls();
}

async function openPdf(file) {
  stopSpeech();
  setBusy(true, "Abrindo documento…", "Preparando as páginas.");
  setStatus("Abrindo PDF", file.name);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
    currentPage = 1;
    ui.documentName.textContent = file.name;
    ui.pageNumber.max = String(pdf.numPages);
    ui.empty.classList.add("hidden");
    ui.canvas.classList.remove("hidden");
    await renderPage();
  } catch (error) {
    console.error(error);
    pdf = null;
    ui.canvas.classList.add("hidden");
    ui.empty.classList.remove("hidden");
    setBusy(false);
    setStatus("Não foi possível abrir", "Verifique se o PDF está protegido por senha ou danificado.", "error");
    setControls();
  }
}

async function renderPage(forceOcr = false) {
  if (!pdf) return;
  const request = ++pageRequest;
  stopSpeech();
  updateText("", "Analisando");
  setBusy(true, `Preparando página ${currentPage}…`, "Extraindo o texto do documento.");
  ui.pageNumber.value = String(currentPage);
  ui.pageCount.textContent = `Página ${currentPage} de ${pdf.numPages}`;
  setControls();

  try {
    const page = await pdf.getPage(currentPage);
    const rawViewport = page.getViewport({ scale: 1 });
    const maxWidth = Math.min(1250, Math.max(720, window.innerWidth * .72));
    const scale = Math.min(2.2, Math.max(1.2, maxWidth / rawViewport.width));
    const viewport = page.getViewport({ scale });
    const canvas = ui.canvas;
    const context = canvas.getContext("2d", { alpha: false });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: context, viewport }).promise;
    if (request !== pageRequest) return;

    let digitalText = "";
    if (!forceOcr) {
      const content = await page.getTextContent();
      digitalText = content.items.map((item) => item.str || "").join(" ").replace(/\s+/g, " ").trim();
    }
    if (digitalText.length >= 30 && !forceOcr) {
      updateText(digitalText, "Texto digital");
      setStatus("Pronto para leitura", "O texto digital desta página foi encontrado.", "ready");
      setBusy(false);
    } else {
      await recognizeCanvas(request);
    }
  } catch (error) {
    console.error(error);
    setBusy(false);
    setStatus("Erro na página", error.message || "Não foi possível processar esta página.", "error");
  }
}

async function recognizeCanvas(request) {
  setBusy(true, "Reconhecendo página escaneada…", "O OCR está lendo a imagem. Na primeira vez pode demorar.");
  ui.ocrProgress.value = 0;
  ui.modeBadge.textContent = "OCR";
  if (!window.Tesseract) throw new Error("O módulo de reconhecimento não carregou. Conecte-se à internet e tente novamente.");
  const result = await window.Tesseract.recognize(ui.canvas, "por", {
    logger(message) {
      if (message.progress != null) ui.ocrProgress.value = message.progress;
      if (message.status) ui.progressText.textContent = `${message.status} ${Math.round((message.progress || 0) * 100)}%`;
    }
  });
  if (request !== pageRequest) return;
  updateText(result.data.text || "", "OCR escaneado");
  setBusy(false);
  if (pageText) setStatus("Texto escaneado reconhecido", "A página está pronta para leitura.", "ready");
  else setStatus("Texto não encontrado", "Tente uma página com imagem mais nítida.", "error");
}

function loadVoices() {
  voices = speechSynthesis.getVoices();
  const portuguese = voices.filter((voice) => voice.lang.toLowerCase().startsWith("pt"));
  const list = portuguese.length ? portuguese : voices;
  ui.voiceSelect.innerHTML = "";
  list.forEach((voice) => {
    const option = document.createElement("option");
    option.value = voice.name;
    option.textContent = `${voice.name} (${voice.lang})`;
    ui.voiceSelect.append(option);
  });
}

function selectedVoice() {
  return voices.find((voice) => voice.name === ui.voiceSelect.value) ||
    voices.find((voice) => voice.lang.toLowerCase() === "pt-br") ||
    voices.find((voice) => voice.lang.toLowerCase().startsWith("pt"));
}

function speakCurrent() {
  const text = excerpts[currentExcerpt];
  if (!text) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "pt-BR";
  utterance.rate = Number(ui.speed.value);
  const voice = selectedVoice();
  if (voice) utterance.voice = voice;
  utterance.onstart = () => {
    speaking = true; paused = false; ui.playPause.textContent = "⏸ Pausar";
    setStatus("Lendo em voz alta", `Trecho ${currentExcerpt + 1} de ${excerpts.length}.`, "ready");
  };
  utterance.onend = () => {
    speaking = false;
    if (currentExcerpt < excerpts.length - 1) {
      currentExcerpt += 1; setControls(); speakCurrent();
    } else {
      ui.playPause.textContent = "▶ Ler";
      setStatus("Leitura concluída", "A página chegou ao fim.", "ready");
    }
  };
  utterance.onerror = (event) => {
    if (event.error !== "canceled" && event.error !== "interrupted") {
      setStatus("Falha na voz", "Verifique se há uma voz em português instalada no aparelho.", "error");
    }
  };
  speechSynthesis.speak(utterance);
}

function toggleSpeech() {
  if (speaking && !paused) {
    speechSynthesis.pause(); paused = true; ui.playPause.textContent = "▶ Continuar";
  } else if (paused) {
    speechSynthesis.resume(); paused = false; ui.playPause.textContent = "⏸ Pausar";
  } else speakCurrent();
}

function stopSpeech() {
  speechSynthesis.cancel();
  speaking = false; paused = false;
  ui.playPause.textContent = "▶ Ler";
}

function moveExcerpt(amount) {
  if (!excerpts.length) return;
  stopSpeech();
  currentExcerpt = Math.max(0, Math.min(excerpts.length - 1, currentExcerpt + amount));
  setControls();
  speakCurrent();
}

async function goToPage(page) {
  if (!pdf) return;
  const target = Math.max(1, Math.min(pdf.numPages, Number(page)));
  if (target === currentPage) return;
  currentPage = target;
  await renderPage();
}

ui.pdfInput.addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (file) openPdf(file);
});
ui.previousPage.addEventListener("click", () => goToPage(currentPage - 1));
ui.nextPage.addEventListener("click", () => goToPage(currentPage + 1));
ui.pageNumber.addEventListener("change", () => goToPage(ui.pageNumber.value));
ui.extractButton.addEventListener("click", () => renderPage(true));
ui.playPause.addEventListener("click", toggleSpeech);
ui.stopButton.addEventListener("click", stopSpeech);
ui.previousExcerpt.addEventListener("click", () => moveExcerpt(-1));
ui.nextExcerpt.addEventListener("click", () => moveExcerpt(1));
ui.speed.addEventListener("input", () => {
  ui.speedValue.textContent = `${Number(ui.speed.value).toFixed(1).replace(".", ",")}×`;
});

speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
loadVoices();
setControls();

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  ui.installButton.classList.remove("hidden");
});
ui.installButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  ui.installButton.classList.add("hidden");
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js"));
}
