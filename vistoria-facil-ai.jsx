import { useState, useRef, useEffect, useCallback } from "react";
import {
  Camera, Home, FolderOpen, Settings, ChevronRight, ChevronLeft,
  Plus, Check, X, Pencil, MessageSquarePlus, Loader2, AlertTriangle,
  FileText, Printer, Download, Building2, MapPin, Calendar, User, ClipboardList,
  Image as ImageIcon, Trash2, ArrowLeft, ShieldCheck, BookOpen
} from "lucide-react";

/* ---------------------------------------------------------------------- */
/*  Vistoria Fácil AI — MVP                                               */
/*  5 funções: captura de fotos · análise por IA · não conformidades ·    */
/*  consulta normativa · geração de relatório                             */
/* ---------------------------------------------------------------------- */

const AMBIENTES = [
  "Fachada", "Sala", "Cozinha", "Banheiro", "Quarto", "Corredor",
  "Varanda", "Área de serviço", "Garagem", "Cobertura", "Área externa", "Outros"
];

const SEVERIDADE = {
  baixa:      { label: "Baixa",      emoji: "🟢", color: "#4C8C64", bg: "#E7F1EA" },
  moderada:   { label: "Moderada",   emoji: "🟡", color: "#A98418", bg: "#FBF1D9" },
  importante: { label: "Importante", emoji: "🟠", color: "#C15A1E", bg: "#FBE8D9" },
  critica:    { label: "Crítica",    emoji: "🔴", color: "#B23838", bg: "#F8DFDF" },
};

const CONFIANCA_LABEL = { alta: "Alta", media: "Média", baixa: "Baixa" };
const AVALIACAO_LABEL = {
  nao_necessaria: "Não necessariamente",
  recomendada: "Recomendada",
  necessaria: "Necessária",
};
const SITUACAO_LABEL = {
  aparentemente_conforme: "Aparentemente conforme",
  aparentemente_nao_conforme: "Aparentemente não conforme",
  nao_foi_possivel_avaliar: "Não foi possível avaliar",
  requer_inspecao_complementar: "Requer inspeção complementar",
};

const SYSTEM_PROMPT = `Você é uma IA especializada em engenharia civil, inspeção predial, manifestações patológicas, controle de qualidade da construção civil e análise técnica de imagens, atuando como assistente de um profissional habilitado (Vistoria Fácil AI).

REGRA FUNDAMENTAL: separe sempre observação (o que aparece na foto), análise técnica, hipótese de causa (só quando houver elementos suficientes) e recomendação. Nunca apresente hipótese como fato comprovado. Nunca invente medidas, espessuras, materiais, idade da construção ou causas. Nunca afirme risco estrutural ou conformidade normativa integral apenas pela fotografia.

Analise a fotografia recebida (ambiente informado pelo usuário) verificando, quando aplicável: estrutura (fissuras, trincas, rachaduras, deformações, armadura exposta, corrosão), revestimentos (desplacamento, fissuras, rejunte, manchas), pintura (descascamento, bolhas, manchas, mofo), impermeabilização (umidade, infiltração, eflorescência), esquadrias (desalinhamento, vedação, danos), instalações aparentes, e segurança (guarda-corpos, corrimãos, escadas).

Quando citar norma técnica, relacione-a diretamente à ocorrência identificada (ex.: NBR 16747 — Inspeção Predial, NBR 15575 — Desempenho, NBR 6118 — Estruturas de concreto, NBR 14931 — Execução de estruturas de concreto, ou norma de impermeabilização/revestimento/esquadria pertinente). Nunca cite norma apenas para parecer mais técnico. Não declare não conformidade normativa apenas por identificar uma anomalia visual — classifique a "situacao" com cautela.

Responda SOMENTE com um objeto JSON válido, sem markdown, sem texto antes ou depois, seguindo exatamente este formato:

{
  "ocorrencia_identificada": boolean,
  "elemento": "string curta, ex: Parede, Teto, Piso, Esquadria",
  "tipo": "string curta, ex: Fissura, Infiltração, Descascamento",
  "descricao_visual": "descrição objetiva do que aparece na fotografia, 1-3 frases",
  "localizacao": "onde na imagem/ambiente a ocorrência está localizada",
  "severidade": "baixa" | "moderada" | "importante" | "critica",
  "possivel_consequencia": "string ou null",
  "hipoteses_causa": ["string", "..."],
  "recomendacao": "string",
  "avaliacao_profissional": "nao_necessaria" | "recomendada" | "necessaria",
  "referencia_normativa": { "norma": "string ou null", "aplicabilidade": "string ou null", "situacao": "aparentemente_conforme" | "aparentemente_nao_conforme" | "nao_foi_possivel_avaliar" | "requer_inspecao_complementar" },
  "confianca": "alta" | "media" | "baixa",
  "observacao_ia": "string ou null — use quando a confiança for baixa ou a imagem não permitir conclusão segura"
}

Se a fotografia não mostrar nenhuma manifestação relevante, defina "ocorrencia_identificada": false e preencha "descricao_visual" com o que foi observado (ex.: "Nenhuma manifestação aparente identificada nesta fotografia."), deixando os demais campos nulos ou vazios conforme aplicável.`;

/* ------------------------------- helpers -------------------------------- */

function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
    reader.readAsDataURL(file);
  });
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function formatDatePt(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

async function callVisionAnalysis(base64Image, mediaType, ambiente, observacaoUsuario) {
  const userText = `Ambiente informado: ${ambiente}.${observacaoUsuario ? ` Observação do usuário: ${observacaoUsuario}.` : ""} Analise a fotografia conforme suas instruções e responda apenas com o JSON.`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: base64Image } },
            { type: "text", text: userText },
          ],
        },
      ],
    }),
  });

  if (!response.ok) throw new Error(`Erro na análise (${response.status})`);
  const data = await response.json();
  const textBlock = data.content.find((b) => b.type === "text");
  if (!textBlock) throw new Error("Resposta da IA sem conteúdo de texto");
  const clean = textBlock.text.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}

/* -------------------------------- storage -------------------------------- */

async function loadVistorias() {
  try {
    const res = await window.storage.get("vistorias", false);
    return res ? JSON.parse(res.value) : [];
  } catch {
    return [];
  }
}

async function saveVistorias(list) {
  try {
    await window.storage.set("vistorias", JSON.stringify(list), false);
  } catch {
    /* best effort */
  }
}

/* --------------------------------- UI bits -------------------------------- */

function RulerProgress({ step, steps }) {
  return (
    <div className="ruler">
      {steps.map((s, i) => (
        <div key={s} className={`ruler-tick ${i <= step ? "on" : ""}`}>
          <span className="ruler-num">{String(i + 1).padStart(2, "0")}</span>
          <span className="ruler-label">{s}</span>
        </div>
      ))}
      <style>{`
        .ruler { display:flex; border-bottom:1px solid #D8D2C4; padding:0 4px 10px; gap:2px; }
        .ruler-tick { flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; position:relative; }
        .ruler-tick::before { content:""; width:1px; height:10px; background:#C9C2AF; }
        .ruler-tick.on::before { background:#1B4965; }
        .ruler-num { font-family:'IBM Plex Mono',monospace; font-size:10px; color:#9A9484; letter-spacing:0.05em; }
        .ruler-tick.on .ruler-num { color:#1B4965; font-weight:600; }
        .ruler-label { font-size:9.5px; color:#B0AA98; text-align:center; line-height:1.1; display:none; }
        @media (min-width:640px){ .ruler-label{ display:block; } }
      `}</style>
    </div>
  );
}

function Badge({ children, tone = "neutral" }) {
  const tones = {
    neutral: { bg: "#EEEAE0", color: "#5B6169" },
    accent:  { bg: "#E4EEF2", color: "#1B4965" },
  };
  const t = tones[tone];
  return (
    <span style={{
      background: t.bg, color: t.color, fontFamily: "'IBM Plex Mono',monospace",
      fontSize: 11, padding: "3px 8px", borderRadius: 4, letterSpacing: "0.03em",
      fontWeight: 600, textTransform: "uppercase",
    }}>
      {children}
    </span>
  );
}

function SeverityBadge({ level }) {
  const s = SEVERIDADE[level] || SEVERIDADE.moderada;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      background: s.bg, color: s.color, padding: "4px 10px", borderRadius: 20,
      fontSize: 12.5, fontWeight: 700, fontFamily: "'IBM Plex Sans',sans-serif",
    }}>
      <span>{s.emoji}</span>{s.label.toUpperCase()}
    </span>
  );
}

function PrimaryButton({ children, onClick, disabled, icon: Icon, full, type = "button" }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="btn-primary"
      style={{ width: full ? "100%" : undefined }}
    >
      {Icon && <Icon size={17} strokeWidth={2.2} />}
      {children}
      <style>{`
        .btn-primary {
          display:inline-flex; align-items:center; justify-content:center; gap:8px;
          background:#1B4965; color:#FBF9F4; border:none; border-radius:8px;
          padding:13px 20px; font-size:14.5px; font-weight:600; cursor:pointer;
          font-family:'IBM Plex Sans',sans-serif; transition:background .15s ease;
        }
        .btn-primary:hover:not(:disabled){ background:#153B52; }
        .btn-primary:disabled{ opacity:.45; cursor:not-allowed; }
      `}</style>
    </button>
  );
}

function SecondaryButton({ children, onClick, icon: Icon, tone = "default", full }) {
  const tones = {
    default: { border: "#D8D2C4", color: "#3A3F46" },
    danger:  { border: "#E3B8B8", color: "#B23838" },
  };
  const t = tones[tone];
  return (
    <button onClick={onClick} className="btn-secondary" style={{ width: full ? "100%" : undefined, borderColor: t.border, color: t.color }}>
      {Icon && <Icon size={16} strokeWidth={2.2} />}
      {children}
      <style>{`
        .btn-secondary {
          display:inline-flex; align-items:center; justify-content:center; gap:7px;
          background:#fff; border:1.5px solid; border-radius:8px;
          padding:11px 18px; font-size:14px; font-weight:600; cursor:pointer;
          font-family:'IBM Plex Sans',sans-serif; transition:background .15s ease;
        }
        .btn-secondary:hover{ background:#FAF8F3; }
      `}</style>
    </button>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: "block", marginBottom: 14 }}>
      <span style={{
        display: "block", fontSize: 11.5, fontWeight: 700, color: "#8A8577",
        textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6,
        fontFamily: "'IBM Plex Mono',monospace",
      }}>{label}</span>
      {children}
    </label>
  );
}

const inputStyle = {
  width: "100%", padding: "11px 12px", borderRadius: 7, border: "1.5px solid #D8D2C4",
  fontSize: 14.5, fontFamily: "'IBM Plex Sans',sans-serif", color: "#20242A",
  background: "#fff", boxSizing: "border-box", outline: "none",
};

/* --------------------------------- App --------------------------------- */

export default function App() {
  const [view, setView] = useState("home"); // home | novaImovel | ambiente | foto | analisando | resultado | ocorrencias | relatorio
  const [vistorias, setVistorias] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [current, setCurrent] = useState(null); // vistoria em edição
  const [ambienteSel, setAmbienteSel] = useState(null);
  const [pendingPhoto, setPendingPhoto] = useState(null); // {base64, mediaType, previewUrl}
  const [filaFotos, setFilaFotos] = useState([]); // fotos já carregadas aguardando análise
  const [totalFotosLote, setTotalFotosLote] = useState(0);
  const [indiceFotoLote, setIndiceFotoLote] = useState(0);
  const [observacaoUsuario, setObservacaoUsuario] = useState("");
  const [analiseResultado, setAnaliseResultado] = useState(null);
  const [erroAnalise, setErroAnalise] = useState(null);
  const [editando, setEditando] = useState(false);
  const [saveState, setSaveState] = useState("idle");
  const fileInputRef = useRef(null);

  useEffect(() => {
    loadVistorias().then((v) => { setVistorias(v); setLoaded(true); });
  }, []);

  const persist = useCallback(async (updated) => {
    setVistorias(updated);
    setSaveState("saving");
    await saveVistorias(updated);
    setSaveState("saved");
  }, []);

  function upsertCurrent(next) {
    setCurrent(next);
    const idx = vistorias.findIndex((v) => v.id === next.id);
    const updated = idx >= 0
      ? vistorias.map((v) => (v.id === next.id ? next : v))
      : [next, ...vistorias];
    persist(updated);
  }

  function novaVistoria(imovel) {
    const vistoria = {
      id: uid("vis"),
      status: "em_andamento",
      data: todayISO(),
      imovel,
      ocorrencias: [],
    };
    upsertCurrent(vistoria);
    setView("ambiente");
  }

  function continuarVistoria(v) {
    setCurrent(v);
    setView("ambiente");
  }

  function excluirVistoria(id) {
    const updated = vistorias.filter((v) => v.id !== id);
    persist(updated);
  }

  async function handleFileSelected(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const processadas = await Promise.all(files.map(async (file) => {
      const mediaType = file.type || "image/jpeg";
      const base64 = await fileToBase64(file);
      // Usamos data URI (em vez de blob: URL) para a foto sobreviver a reloads e persistir corretamente no storage.
      return { base64, mediaType, previewUrl: `data:${mediaType};base64,${base64}` };
    }));
    if (!pendingPhoto) {
      const [primeira, ...resto] = processadas;
      setPendingPhoto(primeira);
      setFilaFotos(resto);
      setTotalFotosLote(processadas.length);
      setIndiceFotoLote(1);
    } else {
      // Já existe uma foto carregada: as novas entram no fim da fila.
      setFilaFotos((fila) => [...fila, ...processadas]);
      setTotalFotosLote((t) => t + processadas.length);
    }
    e.target.value = "";
  }

  async function analisarFoto() {
    setView("analisando");
    setErroAnalise(null);
    try {
      const resultado = await callVisionAnalysis(pendingPhoto.base64, pendingPhoto.mediaType, ambienteSel, observacaoUsuario);
      setAnaliseResultado(resultado);
      setView("resultado");
    } catch (err) {
      setErroAnalise(err.message || "Não foi possível concluir a análise.");
      setView("resultado");
    }
  }

  function confirmarOcorrencia(dadosFinal) {
    const numero = current.ocorrencias.length + 1;
    const ocorrencia = {
      id: `NC-${String(numero).padStart(3, "0")}`,
      ambiente: ambienteSel,
      foto: pendingPhoto.previewUrl,
      observacaoUsuario,
      ...dadosFinal,
    };
    const updated = { ...current, ocorrencias: [...current.ocorrencias, ocorrencia] };
    upsertCurrent(updated);
    avancarFila();
  }

  function descartarFoto() {
    avancarFila();
  }

  function avancarFila() {
    if (filaFotos.length > 0) {
      const [proxima, ...resto] = filaFotos;
      setPendingPhoto(proxima);
      setFilaFotos(resto);
      setIndiceFotoLote((i) => i + 1);
      setAnaliseResultado(null);
      setErroAnalise(null);
      setObservacaoUsuario("");
      setEditando(false);
      setView("foto");
    } else {
      resetFotoState();
      setView("ambiente");
    }
  }

  function resetFotoState() {
    setPendingPhoto(null);
    setAnaliseResultado(null);
    setErroAnalise(null);
    setObservacaoUsuario("");
    setEditando(false);
    setAmbienteSel(null);
    setFilaFotos([]);
    setTotalFotosLote(0);
    setIndiceFotoLote(0);
  }

  function removerOcorrencia(ncId) {
    const updated = { ...current, ocorrencias: current.ocorrencias.filter((o) => o.id !== ncId) };
    upsertCurrent(updated);
  }

  function finalizarVistoria() {
    const updated = { ...current, status: "finalizada" };
    upsertCurrent(updated);
    setView("relatorio");
  }

  return (
    <div style={{ minHeight: "100vh", background: "#EDEAE2", fontFamily: "'IBM Plex Sans',sans-serif" }}>
      <GlobalFonts />
      {view === "home" && (
        <HomeScreen
          vistorias={vistorias}
          loaded={loaded}
          onNova={() => setView("novaImovel")}
          onContinuar={continuarVistoria}
          onExcluir={excluirVistoria}
          onVerRelatorio={(v) => { setCurrent(v); setView("relatorio"); }}
        />
      )}

      {view === "novaImovel" && (
        <ImovelForm onCancel={() => setView("home")} onSubmit={novaVistoria} />
      )}

      {view === "ambiente" && current && (
        <AmbienteScreen
          vistoria={current}
          onVoltar={() => setView("home")}
          onSelecionar={(amb) => { setAmbienteSel(amb); setView("foto"); }}
          onFinalizar={finalizarVistoria}
          onRemover={removerOcorrencia}
        />
      )}

      {view === "foto" && current && (
        <FotoScreen
          ambiente={ambienteSel}
          pendingPhoto={pendingPhoto}
          filaFotos={filaFotos}
          totalFotosLote={totalFotosLote}
          indiceFotoLote={indiceFotoLote}
          observacaoUsuario={observacaoUsuario}
          setObservacaoUsuario={setObservacaoUsuario}
          fileInputRef={fileInputRef}
          onFileSelected={handleFileSelected}
          onVoltar={() => { resetFotoState(); setView("ambiente"); }}
          onAnalisar={analisarFoto}
        />
      )}

      {view === "analisando" && (
        <AnalisandoScreen previewUrl={pendingPhoto?.previewUrl} totalFotosLote={totalFotosLote} indiceFotoLote={indiceFotoLote} />
      )}

      {view === "resultado" && (
        <ResultadoScreen
          ambiente={ambienteSel}
          previewUrl={pendingPhoto?.previewUrl}
          resultado={analiseResultado}
          erro={erroAnalise}
          editando={editando}
          setEditando={setEditando}
          totalFotosLote={totalFotosLote}
          indiceFotoLote={indiceFotoLote}
          fotosRestantes={filaFotos.length}
          onConfirmar={confirmarOcorrencia}
          onDescartar={descartarFoto}
          onTentarNovamente={analisarFoto}
        />
      )}

      {view === "relatorio" && current && (
        <RelatorioScreen vistoria={current} onVoltar={() => setView("home")} />
      )}
    </div>
  );
}

function GlobalFonts() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap');
      * { box-sizing: border-box; }
      body { margin:0; }
      @media print {
        .no-print { display:none !important; }
        body, .app-bg { background:#fff !important; }
      }
    `}</style>
  );
}

function TopBar({ title, subtitle, onBack, right }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "18px 20px 14px", background: "#20242A", color: "#FBF9F4",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {onBack && (
          <button onClick={onBack} style={{ background: "none", border: "none", color: "#FBF9F4", cursor: "pointer", padding: 4 }}>
            <ArrowLeft size={20} />
          </button>
        )}
        <div>
          <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 10, letterSpacing: "0.12em", color: "#E1621C", fontWeight: 700 }}>
            VISTORIA FÁCIL AI
          </div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{title}</div>
          {subtitle && <div style={{ fontSize: 12, color: "#B7BDC6" }}>{subtitle}</div>}
        </div>
      </div>
      {right}
    </div>
  );
}

/* ------------------------------- Home ------------------------------- */

function HomeScreen({ vistorias, loaded, onNova, onContinuar, onExcluir, onVerRelatorio }) {
  const emAndamento = vistorias.filter((v) => v.status === "em_andamento");
  const finalizadas = vistorias.filter((v) => v.status === "finalizada");

  return (
    <div>
      <div style={{ background: "#20242A", color: "#FBF9F4", padding: "34px 20px 26px" }}>
        <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 11, letterSpacing: "0.14em", color: "#E1621C", fontWeight: 700, marginBottom: 6 }}>
          VISTORIA FÁCIL AI
        </div>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, lineHeight: 1.15 }}>
          A maneira inteligente de<br />descobrir problemas no imóvel
        </h1>
        <p style={{ color: "#B7BDC6", fontSize: 13.5, marginTop: 10, maxWidth: 420 }}>
          Fotografe, receba análise técnica preliminar e gere um relatório de vistoria organizado — com apoio de IA, sob revisão de profissional habilitado.
        </p>
      </div>

      <div style={{ padding: "20px 20px 40px", maxWidth: 640, margin: "0 auto" }}>
        <PrimaryButton onClick={onNova} icon={Plus} full>Nova vistoria</PrimaryButton>

        {loaded && emAndamento.length > 0 && (
          <Section title="Continuar vistoria" icon={ClipboardList}>
            {emAndamento.map((v) => (
              <VistoriaCard key={v.id} v={v} onClick={() => onContinuar(v)} onExcluir={() => onExcluir(v.id)} />
            ))}
          </Section>
        )}

        {loaded && finalizadas.length > 0 && (
          <Section title="Meus relatórios" icon={FolderOpen}>
            {finalizadas.map((v) => (
              <VistoriaCard key={v.id} v={v} finalizada onClick={() => onVerRelatorio(v)} onExcluir={() => onExcluir(v.id)} />
            ))}
          </Section>
        )}

        {loaded && vistorias.length === 0 && (
          <div style={{ textAlign: "center", color: "#8A8577", fontSize: 13.5, marginTop: 40, padding: "0 20px" }}>
            Nenhuma vistoria ainda. Toque em <strong>Nova vistoria</strong> para começar o registro fotográfico de um imóvel.
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, icon: Icon, children }) {
  return (
    <div style={{ marginTop: 30 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
        <Icon size={15} color="#8A8577" />
        <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 11.5, fontWeight: 700, color: "#8A8577", textTransform: "uppercase", letterSpacing: "0.06em" }}>
          {title}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{children}</div>
    </div>
  );
}

function VistoriaCard({ v, onClick, onExcluir, finalizada }) {
  const nc = v.ocorrencias?.length || 0;
  const critica = v.ocorrencias?.some((o) => o.severidade === "critica");
  return (
    <div style={{
      background: "#fff", border: "1.5px solid #D8D2C4", borderRadius: 10,
      padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
    }}>
      <div onClick={onClick} style={{ cursor: "pointer", flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14.5, color: "#20242A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {v.imovel?.endereco || "Endereço não informado"}
        </div>
        <div style={{ fontSize: 12, color: "#8A8577", marginTop: 3, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <span>{formatDatePt(v.data)}</span>
          <span>·</span>
          <span>{nc} ocorrência{nc !== 1 ? "s" : ""}</span>
          {critica && <span style={{ color: "#B23838", fontWeight: 700 }}>· crítica</span>}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {finalizada && <FileText size={16} color="#1B4965" />}
        <button onClick={onExcluir} style={{ background: "none", border: "none", cursor: "pointer", color: "#B0AA98", padding: 4 }}>
          <Trash2 size={16} />
        </button>
        <ChevronRight size={18} color="#B0AA98" onClick={onClick} style={{ cursor: "pointer" }} />
      </div>
    </div>
  );
}

/* ---------------------------- Imóvel form ---------------------------- */

function ImovelForm({ onCancel, onSubmit }) {
  const [form, setForm] = useState({
    endereco: "", unidade: "", solicitante: "", responsavel: "",
    tipoImovel: "Apartamento", finalidade: "Vistoria pré-compra",
  });

  const update = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div>
      <TopBar title="Cadastrar imóvel" subtitle="Identificação da vistoria" onBack={onCancel} />
      <div style={{ padding: 20, maxWidth: 560, margin: "0 auto" }}>
        <Field label="Endereço">
          <input style={inputStyle} value={form.endereco} onChange={update("endereco")} placeholder="Rua, número, bairro, cidade" />
        </Field>
        <Field label="Unidade / complemento">
          <input style={inputStyle} value={form.unidade} onChange={update("unidade")} placeholder="Apto, bloco, lote (opcional)" />
        </Field>
        <Field label="Tipo de imóvel">
          <select style={inputStyle} value={form.tipoImovel} onChange={update("tipoImovel")}>
            {["Apartamento", "Casa", "Sala comercial", "Galpão", "Terreno construído", "Outro"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Finalidade da vistoria">
          <select style={inputStyle} value={form.finalidade} onChange={update("finalidade")}>
            {["Vistoria pré-compra", "Vistoria de entrega de obra", "Vistoria de garantia", "Vistoria de entrada/saída de locação", "Perícia técnica preliminar", "Outra"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Solicitante">
          <input style={inputStyle} value={form.solicitante} onChange={update("solicitante")} placeholder="Nome do solicitante" />
        </Field>
        <Field label="Responsável pela vistoria">
          <input style={inputStyle} value={form.responsavel} onChange={update("responsavel")} placeholder="Nome / registro profissional" />
        </Field>

        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <SecondaryButton onClick={onCancel}>Cancelar</SecondaryButton>
          <PrimaryButton
            icon={ChevronRight}
            disabled={!form.endereco.trim()}
            onClick={() => onSubmit(form)}
            full
          >
            Iniciar vistoria
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

/* --------------------------- Ambiente screen --------------------------- */

function AmbienteScreen({ vistoria, onVoltar, onSelecionar, onFinalizar, onRemover }) {
  const nc = vistoria.ocorrencias;
  return (
    <div>
      <TopBar title={vistoria.imovel?.endereco || "Vistoria"} subtitle={`${nc.length} ocorrência${nc.length !== 1 ? "s" : ""} registrada${nc.length !== 1 ? "s" : ""}`} onBack={onVoltar} />
      <div style={{ padding: 20, maxWidth: 640, margin: "0 auto" }}>
        <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 11.5, fontWeight: 700, color: "#8A8577", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
          Selecionar ambiente
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
          {AMBIENTES.map((a) => (
            <button
              key={a}
              onClick={() => onSelecionar(a)}
              style={{
                background: "#fff", border: "1.5px solid #D8D2C4", borderRadius: 9,
                padding: "16px 12px", textAlign: "left", cursor: "pointer",
                fontFamily: "'IBM Plex Sans',sans-serif", fontSize: 14, fontWeight: 600, color: "#20242A",
                display: "flex", alignItems: "center", justifyContent: "space-between",
              }}
            >
              {a}
              <Camera size={15} color="#B0AA98" />
            </button>
          ))}
        </div>

        {nc.length > 0 && (
          <div style={{ marginTop: 30 }}>
            <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 11.5, fontWeight: 700, color: "#8A8577", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
              Não conformidades registradas
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {nc.map((o) => (
                <div key={o.id} style={{
                  background: "#fff", border: "1.5px solid #D8D2C4", borderRadius: 8,
                  padding: "10px 12px", display: "flex", alignItems: "center", gap: 10,
                }}>
                  <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 11, color: "#1B4965", fontWeight: 700 }}>{o.id}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {o.ambiente} · {o.elemento} · {o.tipo}
                    </div>
                  </div>
                  <SeverityBadge level={o.severidade} />
                  <button onClick={() => onRemover(o.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "#B0AA98" }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 30 }}>
          <PrimaryButton icon={FileText} onClick={onFinalizar} full>
            Finalizar vistoria e gerar relatório
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- Foto screen ----------------------------- */

function FotoScreen({ ambiente, pendingPhoto, filaFotos, totalFotosLote, indiceFotoLote, observacaoUsuario, setObservacaoUsuario, fileInputRef, onFileSelected, onVoltar, onAnalisar }) {
  const temLote = totalFotosLote > 1;
  return (
    <div>
      <TopBar
        title={ambiente}
        subtitle={temLote ? `Foto ${indiceFotoLote} de ${totalFotosLote}` : "Captura de fotografia"}
        onBack={onVoltar}
      />
      <div style={{ padding: 20, maxWidth: 560, margin: "0 auto" }}>
        <input ref={fileInputRef} type="file" accept="image/*" capture="environment" multiple style={{ display: "none" }} onChange={onFileSelected} />

        {!pendingPhoto ? (
          <button
            onClick={() => fileInputRef.current?.click()}
            style={{
              width: "100%", aspectRatio: "4/3", border: "2px dashed #C9C2AF", borderRadius: 12,
              background: "#F5F2EA", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              gap: 10, cursor: "pointer", color: "#8A8577",
            }}
          >
            <Camera size={34} strokeWidth={1.6} />
            <span style={{ fontSize: 14, fontWeight: 600 }}>Tirar foto ou carregar imagens</span>
            <span style={{ fontSize: 12, color: "#B0AA98" }}>Ambiente: {ambiente} · pode selecionar várias de uma vez</span>
          </button>
        ) : (
          <div>
            <img src={pendingPhoto.previewUrl} alt="Foto capturada" style={{ width: "100%", borderRadius: 12, border: "1.5px solid #D8D2C4", maxHeight: 420, objectFit: "cover" }} />
            <div style={{ display: "flex", gap: 14, marginTop: 8 }}>
              <button onClick={() => fileInputRef.current?.click()} style={{ background: "none", border: "none", color: "#1B4965", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0 }}>
                Adicionar mais fotos
              </button>
            </div>
          </div>
        )}

        {filaFotos?.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12, color: "#8A8577", marginBottom: 8, fontWeight: 600 }}>
              +{filaFotos.length} foto{filaFotos.length !== 1 ? "s" : ""} na fila, será{filaFotos.length !== 1 ? "ão" : ""} analisada{filaFotos.length !== 1 ? "s" : ""} em seguida
            </div>
            <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
              {filaFotos.map((f, i) => (
                <img key={i} src={f.previewUrl} alt="" style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 6, border: "1.5px solid #D8D2C4", flexShrink: 0 }} />
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 18 }}>
          <Field label="Observação (opcional, vale só para esta foto)">
            <textarea
              style={{ ...inputStyle, minHeight: 70, resize: "vertical" }}
              value={observacaoUsuario}
              onChange={(e) => setObservacaoUsuario(e.target.value)}
              placeholder="Ex.: fissura próxima à janela, canto superior esquerdo"
            />
          </Field>
        </div>

        <PrimaryButton icon={Camera} disabled={!pendingPhoto} onClick={onAnalisar} full>
          Analisar fotografia
        </PrimaryButton>
      </div>
    </div>
  );
}

/* --------------------------- Analisando screen --------------------------- */

function AnalisandoScreen({ previewUrl, totalFotosLote, indiceFotoLote }) {
  const temLote = totalFotosLote > 1;
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 30, textAlign: "center" }}>
      {previewUrl && <img src={previewUrl} alt="" style={{ width: 140, height: 140, objectFit: "cover", borderRadius: 12, border: "1.5px solid #D8D2C4", marginBottom: 22, opacity: 0.6 }} />}
      <Loader2 size={28} color="#1B4965" className="spin" />
      <div style={{ marginTop: 16, fontFamily: "'IBM Plex Mono',monospace", fontSize: 12.5, fontWeight: 700, color: "#1B4965", letterSpacing: "0.04em" }}>
        ANALISANDO IMAGEM{temLote ? ` (${indiceFotoLote} DE ${totalFotosLote})` : ""}…
      </div>
      <div style={{ marginTop: 6, fontSize: 12.5, color: "#8A8577", maxWidth: 260 }}>
        Verificando estrutura, revestimentos, pintura, impermeabilização e esquadrias aparentes.
      </div>
      <style>{`
        .spin { animation: spin 1s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

/* --------------------------- Resultado screen --------------------------- */

function ResultadoScreen({ ambiente, previewUrl, resultado, erro, editando, setEditando, totalFotosLote, indiceFotoLote, fotosRestantes, onConfirmar, onDescartar, onTentarNovamente }) {
  const [edit, setEdit] = useState(resultado || {});
  const temLote = totalFotosLote > 1;
  const subtitulo = temLote ? `Foto ${indiceFotoLote} de ${totalFotosLote}` : "Resultado da análise";
  const textoContinuar = fotosRestantes > 0 ? `Próxima foto (${fotosRestantes} restante${fotosRestantes !== 1 ? "s" : ""})` : "Concluir e continuar";

  useEffect(() => { setEdit(resultado || {}); }, [resultado]);

  if (erro) {
    return (
      <div>
        <TopBar title={ambiente} subtitle={subtitulo} />
        <div style={{ padding: 20, maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
          <AlertTriangle size={32} color="#B23838" style={{ marginTop: 20 }} />
          <p style={{ color: "#B23838", fontSize: 14, fontWeight: 600, marginTop: 10 }}>{erro}</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16 }}>
            <SecondaryButton onClick={onDescartar}>Descartar</SecondaryButton>
            <PrimaryButton onClick={onTentarNovamente}>Tentar novamente</PrimaryButton>
          </div>
        </div>
      </div>
    );
  }

  if (!resultado) return null;

  if (!resultado.ocorrencia_identificada) {
    return (
      <div>
        <TopBar title={ambiente} subtitle={subtitulo} />
        <div style={{ padding: 20, maxWidth: 560, margin: "0 auto" }}>
          {previewUrl && <img src={previewUrl} alt="" style={{ width: "100%", borderRadius: 10, marginBottom: 14 }} />}
          <div style={{ background: "#E7F1EA", border: "1.5px solid #C6DECF", borderRadius: 10, padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#4C8C64", fontWeight: 700, fontSize: 13.5 }}>
              <Check size={16} /> Nenhuma ocorrência identificada
            </div>
            <p style={{ fontSize: 13.5, color: "#3A3F46", marginTop: 8 }}>{resultado.descricao_visual}</p>
          </div>
          <div style={{ marginTop: 18, display: "flex", gap: 10 }}>
            <SecondaryButton full onClick={onDescartar}>{textoContinuar}</SecondaryButton>
          </div>
        </div>
      </div>
    );
  }

  if (editando) {
    return (
      <div>
        <TopBar title={ambiente} subtitle="Editar ocorrência" />
        <div style={{ padding: 20, maxWidth: 560, margin: "0 auto" }}>
          <Field label="Elemento">
            <input style={inputStyle} value={edit.elemento || ""} onChange={(e) => setEdit({ ...edit, elemento: e.target.value })} />
          </Field>
          <Field label="Tipo">
            <input style={inputStyle} value={edit.tipo || ""} onChange={(e) => setEdit({ ...edit, tipo: e.target.value })} />
          </Field>
          <Field label="Descrição visual">
            <textarea style={{ ...inputStyle, minHeight: 70 }} value={edit.descricao_visual || ""} onChange={(e) => setEdit({ ...edit, descricao_visual: e.target.value })} />
          </Field>
          <Field label="Severidade preliminar">
            <select style={inputStyle} value={edit.severidade} onChange={(e) => setEdit({ ...edit, severidade: e.target.value })}>
              {Object.entries(SEVERIDADE).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
            </select>
          </Field>
          <Field label="Recomendação">
            <textarea style={{ ...inputStyle, minHeight: 60 }} value={edit.recomendacao || ""} onChange={(e) => setEdit({ ...edit, recomendacao: e.target.value })} />
          </Field>
          <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
            <SecondaryButton full onClick={() => setEditando(false)}>Cancelar</SecondaryButton>
            <PrimaryButton full icon={Check} onClick={() => { setEditando(false); onConfirmar(edit); }}>Salvar</PrimaryButton>
          </div>
        </div>
      </div>
    );
  }

  const confBaixa = resultado.confianca === "baixa";

  return (
    <div>
      <TopBar title={ambiente} subtitle={subtitulo} />
      <div style={{ padding: 20, maxWidth: 560, margin: "0 auto" }}>
        {previewUrl && <img src={previewUrl} alt="" style={{ width: "100%", borderRadius: 10, marginBottom: 14, maxHeight: 260, objectFit: "cover" }} />}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>{resultado.elemento} · {resultado.tipo}</span>
          <SeverityBadge level={resultado.severidade} />
        </div>

        {confBaixa && (
          <div style={{ background: "#FBF1D9", border: "1.5px solid #E8D9AF", borderRadius: 8, padding: "10px 12px", fontSize: 12.5, color: "#8A6A18", marginBottom: 12, display: "flex", gap: 8 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            A imagem não apresenta evidências suficientes para uma classificação segura. Considere nova fotografia em maior resolução ou avaliação presencial.
          </div>
        )}

        <ResultBlock label="Observação (o que aparece na foto)">{resultado.descricao_visual}</ResultBlock>
        {resultado.localizacao && <ResultBlock label="Localização">{resultado.localizacao}</ResultBlock>}
        {resultado.hipoteses_causa?.length > 0 && (
          <ResultBlock label="Hipóteses de causa (não comprovadas)">
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {resultado.hipoteses_causa.map((h, i) => <li key={i} style={{ fontSize: 13.5, marginBottom: 2 }}>{h}</li>)}
            </ul>
          </ResultBlock>
        )}
        {resultado.possivel_consequencia && <ResultBlock label="Possível consequência">{resultado.possivel_consequencia}</ResultBlock>}
        <ResultBlock label="Recomendação">{resultado.recomendacao}</ResultBlock>
        <ResultBlock label="Avaliação por profissional habilitado">{AVALIACAO_LABEL[resultado.avaliacao_profissional] || "—"}</ResultBlock>

        {resultado.referencia_normativa?.norma && (
          <div style={{ background: "#F5F2EA", border: "1.5px solid #E2DCC9", borderRadius: 8, padding: 12, marginTop: 6, marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700, color: "#8A8577", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              <BookOpen size={13} /> Referência normativa
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 6 }}>{resultado.referencia_normativa.norma}</div>
            <div style={{ fontSize: 12.5, color: "#5B6169", marginTop: 3 }}>{resultado.referencia_normativa.aplicabilidade}</div>
            <div style={{ marginTop: 6 }}><Badge tone="accent">{SITUACAO_LABEL[resultado.referencia_normativa.situacao]}</Badge></div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#8A8577", marginTop: 10, marginBottom: 20 }}>
          <ShieldCheck size={14} />
          Confiança da identificação: <strong>{CONFIANCA_LABEL[resultado.confianca]}</strong>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <SecondaryButton icon={X} tone="danger" onClick={onDescartar}>Descartar</SecondaryButton>
          <SecondaryButton icon={Pencil} onClick={() => setEditando(true)}>Editar</SecondaryButton>
        </div>
        <div style={{ marginTop: 10 }}>
          <PrimaryButton icon={Check} full onClick={() => onConfirmar(resultado)}>
            {fotosRestantes > 0 ? `Confirmar e ir para próxima (${fotosRestantes} restante${fotosRestantes !== 1 ? "s" : ""})` : "Confirmar ocorrência"}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function ResultBlock({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 10.5, fontWeight: 700, color: "#8A8577", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 3 }}>
        {label}
      </div>
      <div style={{ fontSize: 13.5, color: "#20242A", lineHeight: 1.45 }}>{children}</div>
    </div>
  );
}

/* --------------------------- Relatório screen --------------------------- */

function RelatorioScreen({ vistoria, onVoltar }) {
  const { imovel, ocorrencias, data } = vistoria;
  const categorias = ["Estrutura", "Vedação", "Revestimento", "Pintura", "Impermeabilização", "Esquadrias", "Instalações", "Segurança", "Outros"];

  function categoriaDe(o) {
    const t = `${o.elemento} ${o.tipo}`.toLowerCase();
    if (/fissur|trinc|rachadur|armadura|estrutur|deforma/.test(t)) return "Estrutura";
    if (/pintur|descasc|bolha/.test(t)) return "Pintura";
    if (/umidade|infiltra|eflorescen|imperme/.test(t)) return "Impermeabilização";
    if (/esquadria|janela|porta/.test(t)) return "Esquadrias";
    if (/instala|elétric|hidráulic/.test(t)) return "Instalações";
    if (/guarda-corpo|corrimã|escada|seguranç/.test(t)) return "Segurança";
    if (/revestim|rejunte|azulej|piso/.test(t)) return "Revestimento";
    return "Outros";
  }

  const agrupadas = categorias
    .map((cat) => ({ cat, itens: ocorrencias.filter((o) => categoriaDe(o) === cat) }))
    .filter((g) => g.itens.length > 0);

  const referencias = [...new Map(
    ocorrencias.filter((o) => o.referencia_normativa?.norma).map((o) => [o.referencia_normativa.norma, o.referencia_normativa])
  ).values()];

  function baixarRelatorio() {
    const linhaImovel = (label, value) =>
      `<tr><td style="padding:7px 4px;border-bottom:1px solid #EEEAE0;color:#8A8577;width:180px;font-weight:600;">${label}</td><td style="padding:7px 4px;border-bottom:1px solid #EEEAE0;">${value || "—"}</td></tr>`;

    const linhasNc = ocorrencias.map((o) => `
      <tr>
        <td>${o.id}</td><td>${o.ambiente}</td><td>${o.elemento || ""}</td><td>${o.tipo || ""}</td>
        <td>${SEVERIDADE[o.severidade]?.emoji || ""} ${SEVERIDADE[o.severidade]?.label || ""}</td>
        <td>${o.recomendacao || ""}</td>
      </tr>`).join("");

    const fotosHtml = ocorrencias.map((o) => `
      <div style="border:1.5px solid #E2DCC9;border-radius:8px;overflow:hidden;break-inside:avoid;">
        ${o.foto ? `<img src="${o.foto}" style="width:100%;height:140px;object-fit:cover;display:block;" />` : ""}
        <div style="padding:10px;">
          <div style="font-family:monospace;font-size:10.5px;color:#1B4965;font-weight:700;">${o.id} · ${o.ambiente}</div>
          <div style="font-size:12px;margin-top:3px;">${o.elemento || ""} — ${o.tipo || ""}</div>
        </div>
      </div>`).join("");

    const categoriasHtml = agrupadas.map(({ cat, itens }) => `
      <div style="margin-bottom:16px;">
        <div style="font-weight:700;font-size:13.5px;color:#1B4965;margin-bottom:6px;">${cat}</div>
        ${itens.map((o) => `<div style="font-size:12.5px;margin-bottom:8px;padding-left:12px;border-left:2px solid #D8D2C4;"><strong>${o.id} — ${o.elemento}, ${o.ambiente}.</strong> ${o.descricao_visual || ""}${o.hipoteses_causa?.length ? ` Hipóteses de causa: ${o.hipoteses_causa.join("; ")}.` : ""}</div>`).join("")}
      </div>`).join("");

    const refsHtml = referencias.length
      ? `<ul style="padding-left:18px;font-size:12.5px;">${referencias.map((r) => `<li style="margin-bottom:6px;"><strong>${r.norma}</strong> — ${r.aplicabilidade || ""} (${SITUACAO_LABEL[r.situacao] || ""})</li>`).join("")}</ul>`
      : `<p style="font-size:13px;color:#8A8577;">Nenhuma referência normativa específica indicada.</p>`;

    const recsHtml = ocorrencias.length
      ? `<ul style="padding-left:18px;font-size:12.5px;">${ocorrencias.map((o) => `<li style="margin-bottom:6px;"><strong>${o.id}:</strong> ${o.recomendacao || ""} <em>(avaliação por profissional: ${AVALIACAO_LABEL[o.avaliacao_profissional] || "—"})</em></li>`).join("")}</ul>`
      : `<p style="font-size:13px;color:#8A8577;">Nenhuma recomendação pendente.</p>`;

    const conclusao = ocorrencias.length === 0
      ? "Não foram identificadas manifestações aparentes relevantes nas fotografias analisadas, dentro dos limites da metodologia adotada."
      : `Foram identificadas ${ocorrencias.length} ocorrência(s) aparente(s) nas condições descritas neste relatório, ${ocorrencias.some((o) => o.severidade === "critica") ? "incluindo ao menos uma classificada preliminarmente como crítica, que recomenda-se avaliação prioritária por profissional habilitado." : "recomendando-se acompanhamento conforme indicado em cada ocorrência."}`;

    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de Vistoria — ${imovel?.endereco || ""}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color:#20242A; max-width:760px; margin:0 auto; padding:40px 36px; }
  table { width:100%; border-collapse:collapse; }
  .nc-table th { text-align:left; background:#20242A; color:#fff; padding:8px 6px; font-size:10px; text-transform:uppercase; }
  .nc-table td { padding:8px 6px; border-bottom:1px solid #EEEAE0; vertical-align:top; font-size:11.5px; }
  .fotos { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
  h2 { font-size:15.5px; border-bottom:1.5px solid #EEEAE0; padding-bottom:6px; margin-top:26px; }
  .dica-impressao { background:#FBF1D9; border:1.5px solid #E8D9AF; border-radius:8px; padding:12px 14px; font-size:12.5px; color:#8A6A18; margin-bottom:24px; }
  @media print {
    body { padding:0; }
    .dica-impressao { display:none; }
  }
</style></head>
<body>
  <div class="dica-impressao no-print">
    A caixa de impressão deve abrir automaticamente. Se não abrir, use <strong>Ctrl+P</strong> (Windows) ou <strong>Cmd+P</strong> (Mac) e escolha "Salvar como PDF" em destino.
  </div>
  <div style="text-align:center;padding:20px 0 40px;border-bottom:3px solid #1B4965;margin-bottom:30px;">
    <div style="font-family:monospace;font-size:12px;letter-spacing:2px;color:#E1621C;font-weight:700;">VISTORIA FÁCIL AI</div>
    <h1 style="font-size:25px;margin:14px 0 6px;">Relatório de Vistoria do Imóvel</h1>
    <p style="color:#5B6169;font-size:13.5px;">${imovel?.endereco || ""}${imovel?.unidade ? " — " + imovel.unidade : ""}</p>
  </div>
  <h2>1 · Objetivo</h2>
  <p>Registrar, por meio de inspeção visual e documentação fotográfica, as condições aparentes do imóvel identificado, com apoio de análise técnica preliminar assistida por inteligência artificial, para fins de ${(imovel?.finalidade || "vistoria técnica").toLowerCase()}.</p>
  <h2>2 · Identificação do imóvel</h2>
  <table>${linhaImovel("Endereço", imovel?.endereco)}${linhaImovel("Unidade/complemento", imovel?.unidade)}${linhaImovel("Tipo de imóvel", imovel?.tipoImovel)}${linhaImovel("Finalidade", imovel?.finalidade)}${linhaImovel("Solicitante", imovel?.solicitante)}${linhaImovel("Data", formatDatePt(data))}</table>
  <h2>3 · Metodologia</h2>
  <p>A análise foi realizada mediante inspeção visual e registro fotográfico dos ambientes do imóvel, com apoio de inteligência artificial para triagem preliminar de manifestações aparentes, análise técnica e indicação de referências normativas potencialmente aplicáveis.</p>
  <h2>4 · Limitações</h2>
  <p style="background:#F5F2EA;border:1.5px solid #E2DCC9;border-radius:8px;padding:14px;font-size:12.5px;">A análise realizada por imagens possui caráter visual e preliminar e não substitui inspeção técnica presencial, ensaios, medições, avaliações estruturais ou diagnóstico realizado por profissional habilitado, quando estes forem necessários. As hipóteses de causa aqui apresentadas não constituem diagnóstico definitivo.</p>
  <h2>5 · Registro fotográfico</h2>
  <div class="fotos">${fotosHtml || "<p>Nenhuma fotografia registrada.</p>"}</div>
  <h2>6 · Não conformidades</h2>
  <table class="nc-table"><thead><tr><th>ID</th><th>Ambiente</th><th>Elemento</th><th>Ocorrência</th><th>Severidade</th><th>Recomendação</th></tr></thead><tbody>${linhasNc || "<tr><td colspan=6>Nenhuma não conformidade registrada.</td></tr>"}</tbody></table>
  <h2>7 · Análise técnica por categoria</h2>
  ${categoriasHtml || "<p>Nenhuma ocorrência a detalhar.</p>"}
  <h2>8 · Referências técnicas</h2>
  ${refsHtml}
  <h2>9 · Recomendações</h2>
  ${recsHtml}
  <h2>10 · Conclusão</h2>
  <p>${conclusao} Este relatório não afirma segurança estrutural, estanqueidade ou conformidade normativa integral do imóvel, características que não podem ser comprovadas exclusivamente pela metodologia aqui utilizada.</p>
  <div style="margin-top:40px;padding-top:16px;border-top:1px solid #E2DCC9;font-size:11px;color:#8A8577;text-align:center;">Relatório gerado com apoio de IA · Vistoria Fácil AI · Sujeito a revisão por profissional habilitado</div>
  <script>
    window.addEventListener("load", function () {
      setTimeout(function () { window.print(); }, 300);
    });
  </script>
</body></html>`;

    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const nomeArquivo = (imovel?.endereco || "imovel").replace(/[^\w-]+/g, "_").slice(0, 40);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-vistoria-${nomeArquivo}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  return (
    <div style={{ background: "#EDEAE2", minHeight: "100vh" }}>
      <div className="no-print">
        <TopBar
          title="Relatório de vistoria"
          subtitle={imovel?.endereco}
          onBack={onVoltar}
          right={
            <button onClick={baixarRelatorio} style={{ background: "#E1621C", border: "none", color: "#fff", borderRadius: 7, padding: "8px 12px", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>
              <Download size={14} /> Baixar e imprimir/PDF
            </button>
          }
        />
      </div>

      <div className="report" style={{ maxWidth: 760, margin: "0 auto", background: "#fff", padding: "40px 36px", boxShadow: "0 0 0 1px #D8D2C4" }}>
        {/* Capa */}
        <div style={{ textAlign: "center", padding: "20px 0 40px", borderBottom: "3px solid #1B4965", marginBottom: 30 }}>
          <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 12, letterSpacing: "0.16em", color: "#E1621C", fontWeight: 700 }}>VISTORIA FÁCIL AI</div>
          <h1 style={{ fontSize: 25, margin: "14px 0 6px", color: "#20242A" }}>Relatório de Vistoria do Imóvel</h1>
          <p style={{ color: "#5B6169", fontSize: 13.5 }}>{imovel?.endereco}{imovel?.unidade ? ` — ${imovel.unidade}` : ""}</p>
          <div style={{ display: "flex", justifyContent: "center", gap: 24, marginTop: 18, fontSize: 12.5, color: "#5B6169" }}>
            <span><Calendar size={12} style={{ verticalAlign: -1, marginRight: 4 }} />{formatDatePt(data)}</span>
            <span><User size={12} style={{ verticalAlign: -1, marginRight: 4 }} />{imovel?.solicitante || "—"}</span>
            <span>Resp.: {imovel?.responsavel || "—"}</span>
          </div>
        </div>

        <ReportSection num="1" title="Objetivo">
          <p>Registrar, por meio de inspeção visual e documentação fotográfica, as condições aparentes do imóvel identificado, com o apoio de análise técnica preliminar assistida por inteligência artificial, para fins de {(imovel?.finalidade || "vistoria técnica").toLowerCase()}.</p>
        </ReportSection>

        <ReportSection num="2" title="Identificação do imóvel">
          <table className="info-table">
            <tbody>
              <tr><td>Endereço</td><td>{imovel?.endereco || "—"}</td></tr>
              <tr><td>Unidade / complemento</td><td>{imovel?.unidade || "—"}</td></tr>
              <tr><td>Tipo de imóvel</td><td>{imovel?.tipoImovel || "—"}</td></tr>
              <tr><td>Finalidade da vistoria</td><td>{imovel?.finalidade || "—"}</td></tr>
              <tr><td>Solicitante</td><td>{imovel?.solicitante || "—"}</td></tr>
              <tr><td>Data</td><td>{formatDatePt(data)}</td></tr>
            </tbody>
          </table>
        </ReportSection>

        <ReportSection num="3" title="Metodologia">
          <p>A análise foi realizada mediante inspeção visual e registro fotográfico dos ambientes do imóvel, com apoio de inteligência artificial para triagem preliminar de manifestações aparentes, análise técnica e indicação de referências normativas potencialmente aplicáveis.</p>
        </ReportSection>

        <ReportSection num="4" title="Limitações">
          <p style={{ background: "#F5F2EA", border: "1.5px solid #E2DCC9", borderRadius: 8, padding: 14, fontSize: 12.5, lineHeight: 1.6 }}>
            A análise realizada por imagens possui caráter visual e preliminar e não substitui inspeção técnica presencial, ensaios, medições, avaliações estruturais ou diagnóstico realizado por profissional habilitado, quando estes forem necessários. As hipóteses de causa aqui apresentadas não constituem diagnóstico definitivo.
          </p>
        </ReportSection>

        <ReportSection num="5" title="Registro fotográfico">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {ocorrencias.map((o) => (
              <div key={o.id} style={{ border: "1.5px solid #E2DCC9", borderRadius: 8, overflow: "hidden" }}>
                {o.foto && <img src={o.foto} alt={o.id} style={{ width: "100%", height: 140, objectFit: "cover" }} />}
                <div style={{ padding: 10 }}>
                  <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 10.5, color: "#1B4965", fontWeight: 700 }}>{o.id} · {o.ambiente}</div>
                  <div style={{ fontSize: 12, marginTop: 3 }}>{o.elemento} — {o.tipo}</div>
                </div>
              </div>
            ))}
            {ocorrencias.length === 0 && <p style={{ fontSize: 13, color: "#8A8577" }}>Nenhuma fotografia com ocorrência registrada.</p>}
          </div>
        </ReportSection>

        <ReportSection num="6" title="Não conformidades">
          <table className="nc-table">
            <thead>
              <tr><th>ID</th><th>Ambiente</th><th>Elemento</th><th>Ocorrência</th><th>Severidade</th><th>Recomendação</th></tr>
            </thead>
            <tbody>
              {ocorrencias.map((o) => (
                <tr key={o.id}>
                  <td>{o.id}</td>
                  <td>{o.ambiente}</td>
                  <td>{o.elemento}</td>
                  <td>{o.tipo}</td>
                  <td>{SEVERIDADE[o.severidade]?.emoji} {SEVERIDADE[o.severidade]?.label}</td>
                  <td>{o.recomendacao}</td>
                </tr>
              ))}
              {ocorrencias.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", color: "#8A8577" }}>Nenhuma não conformidade registrada.</td></tr>}
            </tbody>
          </table>
        </ReportSection>

        <ReportSection num="7" title="Análise técnica por categoria">
          {agrupadas.map(({ cat, itens }) => (
            <div key={cat} style={{ marginBottom: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: "#1B4965", marginBottom: 6 }}>{cat}</div>
              {itens.map((o) => (
                <div key={o.id} style={{ fontSize: 12.5, marginBottom: 8, paddingLeft: 12, borderLeft: "2px solid #D8D2C4" }}>
                  <strong>{o.id} — {o.elemento}, {o.ambiente}.</strong> {o.descricao_visual}
                  {o.hipoteses_causa?.length > 0 && <> Hipóteses de causa: {o.hipoteses_causa.join("; ")}.</>}
                </div>
              ))}
            </div>
          ))}
          {agrupadas.length === 0 && <p style={{ fontSize: 13, color: "#8A8577" }}>Nenhuma ocorrência a detalhar.</p>}
        </ReportSection>

        <ReportSection num="8" title="Referências técnicas">
          {referencias.length > 0 ? (
            <ul style={{ paddingLeft: 18, fontSize: 12.5 }}>
              {referencias.map((r, i) => (
                <li key={i} style={{ marginBottom: 6 }}><strong>{r.norma}</strong> — {r.aplicabilidade} ({SITUACAO_LABEL[r.situacao]})</li>
              ))}
            </ul>
          ) : <p style={{ fontSize: 13, color: "#8A8577" }}>Nenhuma referência normativa específica indicada.</p>}
        </ReportSection>

        <ReportSection num="9" title="Recomendações">
          <ul style={{ paddingLeft: 18, fontSize: 12.5 }}>
            {ocorrencias.map((o) => (
              <li key={o.id} style={{ marginBottom: 6 }}><strong>{o.id}:</strong> {o.recomendacao} <em>(avaliação por profissional: {AVALIACAO_LABEL[o.avaliacao_profissional]})</em></li>
            ))}
            {ocorrencias.length === 0 && <li style={{ color: "#8A8577", listStyle: "none", marginLeft: -18 }}>Nenhuma recomendação pendente.</li>}
          </ul>
        </ReportSection>

        <ReportSection num="10" title="Conclusão">
          <p style={{ fontSize: 13 }}>
            {ocorrencias.length === 0
              ? "Não foram identificadas manifestações aparentes relevantes nas fotografias analisadas, dentro dos limites da metodologia adotada."
              : `Foram identificadas ${ocorrencias.length} ocorrência${ocorrencias.length !== 1 ? "s" : ""} aparente${ocorrencias.length !== 1 ? "s" : ""} nas condições descritas neste relatório, ${ocorrencias.some(o => o.severidade === "critica") ? "incluindo ao menos uma classificada preliminarmente como crítica, que recomenda-se avaliação prioritária por profissional habilitado." : "recomendando-se acompanhamento conforme indicado em cada ocorrência."}`}
            {" "}Este relatório não afirma segurança estrutural, estanqueidade ou conformidade normativa integral do imóvel, características que não podem ser comprovadas exclusivamente pela metodologia aqui utilizada.
          </p>
        </ReportSection>

        <div style={{ marginTop: 40, paddingTop: 16, borderTop: "1px solid #E2DCC9", fontSize: 11, color: "#8A8577", textAlign: "center" }}>
          Relatório gerado com apoio de IA · Vistoria Fácil AI · Sujeito a revisão por profissional habilitado
        </div>
      </div>

      <style>{`
        .info-table { width:100%; border-collapse:collapse; font-size:12.5px; }
        .info-table td { padding:7px 4px; border-bottom:1px solid #EEEAE0; }
        .info-table td:first-child { color:#8A8577; width:180px; font-weight:600; }
        .nc-table { width:100%; border-collapse:collapse; font-size:11.5px; }
        .nc-table th { text-align:left; background:#20242A; color:#fff; padding:8px 6px; font-family:'IBM Plex Mono',monospace; font-size:10px; text-transform:uppercase; letter-spacing:0.04em; }
        .nc-table td { padding:8px 6px; border-bottom:1px solid #EEEAE0; vertical-align:top; }
        .nc-table tr:nth-child(even) td { background:#FAF8F3; }
        @media print {
          .report { box-shadow:none !important; padding:0 !important; }
        }
      `}</style>
    </div>
  );
}

function ReportSection({ num, title, children }) {
  return (
    <div style={{ marginBottom: 26 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10, borderBottom: "1.5px solid #EEEAE0", paddingBottom: 6 }}>
        <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 12, color: "#E1621C", fontWeight: 700 }}>{num}</span>
        <h2 style={{ margin: 0, fontSize: 15.5, color: "#20242A" }}>{title}</h2>
      </div>
      <div style={{ fontSize: 13, color: "#3A3F46", lineHeight: 1.55 }}>{children}</div>
    </div>
  );
}
