// js-sha256 v0.11.1 (MIT). Leer en bloques mantiene acotada la memoria del panel.
importScripts("./vendor/js-sha256/sha256.js");

self.onmessage = ({ data: archivo }) => {
    const bloque = 4 * 1024 * 1024;
    const lector = new FileReaderSync();
    const hash = self.sha256.create();
    let porcentajeAnterior = 0;
    for (let inicio = 0; inicio < archivo.size; inicio += bloque) {
        const fin = Math.min(inicio + bloque, archivo.size);
        hash.update(lector.readAsArrayBuffer(archivo.slice(inicio, fin)));
        const porcentaje = Math.floor(100 * fin / archivo.size);
        if (porcentaje !== porcentajeAnterior) {
            self.postMessage({ porcentaje });
            porcentajeAnterior = porcentaje;
        }
    }
    self.postMessage({ hex: hash.hex() });
};
