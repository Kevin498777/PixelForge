# Fuente pixel "PixelForge 5x7"

La herramienta Texto usa una fuente bitmap dibujada para este proyecto (no copia ni deriva de otra fuente). Está en `core/src/font.ts`.

- Mayúsculas y números de 5x7 píxeles. Algunos signos son más angostos (I, i, l, puntuación).
- Minúsculas con altura x de 5 píxeles y descendentes (g, j, p, q, y) de 2.
- Español completo: á é í ó ú ü ñ, sus mayúsculas, ¿ y ¡.
- Línea de 11 píxeles de alto: 2 para los acentos de las mayúsculas, 7 de cuerpo y 2 de descendentes. 1 píxel entre letras y entre líneas.
- Tamaños: múltiplos enteros (x1 a x4 en la app).
- Un carácter que la fuente no tiene se dibuja como `?`.

## Licencia

Propuesta: CC0 1.0 (dominio público, https://creativecommons.org/publicdomain/zero/1.0/deed.es). Cualquiera puede usarla, modificarla y redistribuirla, también en juegos comerciales, sin pedir permiso ni citar. Pendiente de confirmación de Anne, junto con la licencia del resto del proyecto (hoy el repositorio no tiene archivo LICENSE).
