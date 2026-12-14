import { MAX_MB } from "./config.js";
import { pesoLegible } from "./util.js";

const REPOSITORIO = "FranchescoSanchez/Algoritmo-y-estrcutura-de-apps-y-taller-de-aplicaciones";
const RELEASES = `https://github.com/${REPOSITORIO}/releases`;
const MB = 1024 * 1024;
const MAX_GITHUB_MB = 1024;

async function calcularHash(archivo, panel, signal) {
    const worker = new Worker(new URL("./verificar-archivo.js", import.meta.url));
    try {
        return await new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            worker.onerror = () => reject(new Error("No se pudo verificar el archivo."));
            worker.onmessage = ({ data }) => {
                if (data.hex) resolve(data.hex);
                else panel.textContent = `Verificando ${archivo.name} · ${data.porcentaje} %`;
            };
            worker.postMessage(archivo);
        });
    } finally {
        worker.terminate();
    }
}

// La misma selección recupera la publicación incluso después de recargar el panel.
async function prepararArchivo(archivo, panel, signal) {
    const hex = await calcularHash(archivo, panel, signal);
    const tag = "portafolio-" + hex.slice(0, 20);
    const parametros = new URLSearchParams({ tag, title: archivo.name, target: "main" });
    return { archivo, tag, digest: "sha256:" + hex, enlace: RELEASES + "/new?" + parametros };
}

async function verificarPublicacion({ archivo, tag, digest }) {
    let respuesta;
    try {
        respuesta = await fetch(`https://api.github.com/repos/${REPOSITORIO}/releases/tags/${tag}`, {
            cache: "no-store", signal: AbortSignal.timeout(20000)
        });
    } catch {
        throw new Error("No se pudo consultar GitHub. Revisa la conexión y vuelve a comprobar.");
    }
    if (respuesta.status === 404) {
        throw new Error(`Falta publicar ${archivo.name} con la etiqueta ${tag}. Si acabas de publicarlo, espera unos segundos y vuelve a comprobar.`);
    }
    if (!respuesta.ok) {
        throw new Error(`GitHub no pudo verificar la publicación (${respuesta.status}). Inténtalo más tarde.`);
    }
    const publicacion = await respuesta.json();
    const adjunto = publicacion.assets.find(a => a.state === "uploaded" &&
        a.size === archivo.size && a.digest === digest &&
        a.browser_download_url.startsWith(RELEASES + "/download/" + tag + "/"));
    if (!adjunto) {
        throw new Error(`La publicación aún no contiene el archivo exacto «${archivo.name}». Revisa el adjunto en GitHub y vuelve a comprobar.`);
    }
    return adjunto.browser_download_url;
}

/** Prepara solo los archivos grandes. Los pequeños siguen su subida habitual. */
export function configurarSubida(input, boton) {
    const panel = document.createElement("div");
    panel.className = "subida-github";
    panel.setAttribute("aria-live", "polite");
    input.parentElement.append(panel);
    const textoOriginal = boton.textContent;
    let seleccion = [];
    let verificacion;

    function limpiar() {
        verificacion?.abort();
        seleccion = [];
        panel.replaceChildren();
        input.setCustomValidity("");
        boton.textContent = textoOriginal;
        boton.disabled = false;
    }

    input.form.addEventListener("reset", limpiar);
    input.addEventListener("change", async () => {
        limpiar();
        const archivos = Array.from(input.files);
        const excedido = archivos.find(a => a.size > MAX_GITHUB_MB * MB);
        if (excedido) {
            panel.textContent = `«${excedido.name}» supera el máximo de 1 GB (${MAX_GITHUB_MB} MB) por archivo.`;
            input.setCustomValidity(panel.textContent);
            return;
        }
        const grandes = archivos.filter(a => a.size > MAX_MB * MB);
        if (!grandes.length) return;

        const actual = seleccion;
        verificacion = new AbortController();
        boton.disabled = true;
        panel.textContent = "Preparando archivos para GitHub…";
        try {
            for (const archivo of grandes) {
                const item = await prepararArchivo(archivo, panel, verificacion.signal);
                if (actual !== seleccion) return;
                actual.push(item);
            }
            panel.innerHTML = `
                <p><strong>Publicar en GitHub Releases</strong></p>
                <p>Abre cada enlace, confirma la etiqueta propuesta y adjunta el archivo indicado en GitHub.
                Pulsa <strong>Publish release</strong> para hacerlo público.</p>
                <div class="adjuntos"></div>
                <p>Una vez publicado, vuelve aquí y pulsa <strong>Comprobar y guardar</strong>.</p>
                <div role="alert"></div>`;
            for (const item of actual) {
                const fila = document.createElement("p");
                const enlace = document.createElement("a");
                enlace.href = item.enlace;
                enlace.target = "_blank";
                enlace.rel = "noopener noreferrer";
                enlace.className = "btn btn-linea btn-mini";
                enlace.textContent = "Abrir GitHub ↗";
                fila.append(enlace, ` ${item.archivo.name} · ${pesoLegible(item.archivo.size)}`);
                panel.querySelector(".adjuntos").append(fila);
            }
            boton.textContent = "Comprobar y guardar";
        } catch {
            if (actual !== seleccion) return;
            panel.textContent = "No se pudo leer el archivo. Vuelve a seleccionarlo.";
            input.setCustomValidity(panel.textContent);
        } finally {
            if (actual === seleccion) boton.disabled = false;
        }
    });

    return async function comprobar() {
        const enlaces = new Map();
        if (!seleccion.length) return enlaces;
        const estado = panel.querySelector('[role="alert"]');
        estado.textContent = "Comprobando archivos en GitHub…";
        try {
            for (const item of seleccion) {
                enlaces.set(item.archivo, await verificarPublicacion(item));
            }
            estado.textContent = "Archivos comprobados en GitHub.";
            return enlaces;
        } catch (error) {
            estado.textContent = error.message;
            throw error;
        }
    };
}
