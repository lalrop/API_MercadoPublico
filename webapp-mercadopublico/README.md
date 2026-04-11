# 🔍 Consulta MercadoPúblico - Web App

Aplicación web para buscar licitaciones en MercadoPúblico.cl sin necesidad de conocimientos de programación. Diseñada para usuarios no técnicos.

## ✨ Características

- ✅ **Interfaz amigable** - Formulario simple, sin código
- ✅ **Múltiples estados** - Busca en activas, publicadas, adjudicadas, etc.
- ✅ **Filtros por términos** - Búsqueda por palabras clave
- ✅ **Filtro por días** - Solo licitaciones recientes
- ✅ **Resultados en tabla** - Visualización clara y ordenada
- ✅ **Descarga CSV** - Exporta a Excel
- ✅ **Búsquedas guardadas** - Guarda configuraciones frecuentes
- ✅ **Gratis** - Usa Cloudflare Pages (dominio .pages.dev incluido)

## 🚀 Despliegue en Cloudflare

### Opción 1: Cloudflare Dashboard (Más fácil)

1. **Crear cuenta** en [cloudflare.com](https://cloudflare.com) (gratis)

2. **Ir a Pages**:
   - Dashboard → Pages → "Create a project"

3. **Subir archivos**:
   - Selecciona "Upload assets"
   - Arrastra todos los archivos de esta carpeta (index.html, styles.css, app.js, worker.js, wrangler.toml)
   - Click en "Deploy site"

4. **Tu sitio estará listo** en ~1 minuto con URL tipo:
   ```
   https://consulta-mercadopublico-xxx.pages.dev
   ```

### Opción 2: Wrangler CLI (Para desarrollo)

```bash
# Instalar Wrangler
npm install -g wrangler

# Login a Cloudflare
wrangler login

# Desplegar
wrangler pages deploy .
```

## 🔧 Configuración del Worker (Opcional pero recomendado)

Para mejor seguridad, el Worker oculta tu ticket de API:

1. **Ir a Workers & Pages** en el dashboard
2. **Crear nuevo Worker** → "Create Service"
3. **Nombre**: `consulta-mp-api`
4. **Pegar código** de `worker.js`
5. **Guardar y desplegar**

6. **En `app.js`**, actualiza la URL del Worker:
   ```javascript
   const CONFIG = {
       WORKER_URL: 'https://consulta-mp-api.tuusuario.workers.dev',
       // ... resto de config
   };
   ```

## 📋 Uso para tu compañero

1. **Abrir la URL** del sitio
2. **Seleccionar estados** (ej: Activas, Publicadas)
3. **Ingresar términos** separados por comas:
   - Ejemplo: `moodle, elearning, capacitación`
4. **(Opcional)** Activar filtro de días
5. **Click en "Buscar"**
6. **Ver resultados** en tabla
7. **Click "Descargar CSV"** para guardar en Excel

## 💾 Guardar búsquedas frecuentes

Después de una búsqueda:
1. Click en **"Guardar búsqueda"**
2. Poner nombre descriptivo
3. Aparecerá en la sección "Búsquedas Guardadas"
4. Click en ▶️ para ejecutarla de nuevo

## 🛠️ Personalización

### Cambiar colores
Edita `styles.css` en la sección `:root`:
```css
:root {
    --primary: #0066cc;  /* Cambia este color */
    /* ... */
}
```

### Agregar más estados
En `index.html`, agrega dentro de `.checkbox-group`:
```html
<label class="checkbox-label">
    <input type="checkbox" name="estados" value="nuevo_estado">
    <span class="checkmark"></span>
    Nuevo Estado
</label>
```

### Cambiar términos por defecto
Edita el placeholder en `index.html`:
```html
<textarea placeholder="tus, terminos, por, defecto...">
```

## 📝 Notas técnicas

- La API de MercadoPúblico tiene rate limits (paciencia en búsquedas grandes)
- El ticket usado es gratuito (limitado a ciertas consultas/día)
- Los resultados se guardan localmente en el navegador (localStorage)

## 🔒 Seguridad

- El ticket de API no se expone al cliente (si usas el Worker)
- Sin backend propio (todo es serverless en Cloudflare)
- Los datos no se guardan en ningún servidor

## 🆘 Solución de problemas

**"No se encontraron resultados"**
- Prueba con términos más amplios
- Asegúrate de seleccionar al menos un estado
- Revisa que los términos estén bien escritos

**"Error al consultar"**
- La API de MercadoPúblico puede estar caída
- Intenta de nuevo en unos minutos
- Revisa tu conexión a internet

**La página no carga**
- Verifica que subiste todos los archivos
- Revisa que la URL esté correcta
- Limpia el caché del navegador (Ctrl+F5)

## 📄 Licencia

Hecho con ❤️ para tu compañero. Usa libremente.

---

¿Dudas? Revisa la documentación de:
- [Cloudflare Pages](https://developers.cloudflare.com/pages/)
- [API MercadoPúblico](http://api.mercadopublico.cl/)
