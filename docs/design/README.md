# Especificación de diseño

Esta carpeta recoge la fase de diseño previa a la implementación. Sus archivos son la especificación visual que el agente orquestador (`CLAUDE.md`) entrega a los subagentes `develop` y `testing`. La aplicación no los usa en tiempo de ejecución.

Son HTML autocontenidos: se abren directamente en el navegador. Los estudios 3D cargan three.js y GSAP desde un CDN con versión fija.

| Carpeta | Contenido | Elección |
|---|---|---|
| `estilos/` | Siete acabados del mismo rig de coche y robot, cada uno con materiales, iluminación, efectos, kit de piezas decorativas y curva de frenado propios. Se pueden girar y transformar. | Los siete entran en la aplicación como acabados seleccionables. |
| `ritmos/` | Tres ritmos de transformación sobre el mismo acabado: seco y mecánico, fluido, y épico con cámara. | Épico con cámara (`03-epico-camara.html`), para todos los acabados y sin versión corta. |
| `web/` | Cinco maquetas de la interfaz (pantalla principal, hangar e inicio de sesión, en escritorio y en móvil). Las imágenes son capturas de los estudios 3D. | Híbrida (`05-hibrido-estudio-hud.html`), sin el rótulo «Espacio» en el botón de transformar. |

Los estudios incluyen un modo de inspección por parámetros de URL: `?p=0..1` fija el progreso de la transformación, `?az=<grados>` el ángulo de cámara y `?still` desactiva la rotación automática.
