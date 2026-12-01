# Fichiers du lecteur de bons non inclus (trop lourds)
`public/ocr/` se recrée avec `npm i tesseract.js` puis : copier `node_modules/tesseract.js/dist/worker.min.js` dans `public/ocr/`,
`node_modules/tesseract.js-core/tesseract-core-{lstm,simd-lstm,relaxedsimd-lstm}.wasm.js` dans `public/ocr/core/`,
et `fra.traineddata.gz` du paquet npm `@tesseract.js-data/fra` (dossier 4.0.0_best_int) dans `public/ocr/lang/`.
