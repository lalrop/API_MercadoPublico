import requests
import csv
import json
import time
from datetime import datetime
import os

# ============================================
# CONFIGURACIÓN
# ============================================
TICKET = "654A7B31-48B1-43AA-A190-911A7AC2E030"
MAX_REINTENTOS = 3
TIEMPO_ESPERA_BASE = 2

# Archivo para guardar búsquedas frecuentes
ARCHIVO_BUSQUEDAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "busquedas_guardadas.json")

# Estados válidos según la API
ESTADOS_VALIDOS = {
    "1": "activas",
    "2": "desiertas",
    "3": "adjudicadas",
    "4": "cerradas",
    "5": "publicadas",
    "6": "revocadas",
    "7": "suspendidas"
}

def cargar_busquedas_guardadas():
    """Carga las búsquedas guardadas desde el archivo JSON"""
    if os.path.exists(ARCHIVO_BUSQUEDAS):
        try:
            with open(ARCHIVO_BUSQUEDAS, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            return {}
    return {}

def guardar_busquedas(busquedas):
    """Guarda las búsquedas en el archivo JSON"""
    with open(ARCHIVO_BUSQUEDAS, 'w', encoding='utf-8') as f:
        json.dump(busquedas, f, ensure_ascii=False, indent=2)

def mostrar_menu_principal():
    """Muestra el menú principal para elegir tipo de búsqueda"""
    print("\n" + "=" * 60)
    print("🔍 CONSULTA MERCADO PÚBLICO - MENÚ PRINCIPAL")
    print("=" * 60)
    print("\n📝 Opciones:")
    print("  1. 🆕 Nueva búsqueda")
    print("  2. 📂 Usar búsqueda guardada")
    print("  3. 🗑️  Administrar búsquedas guardadas")
    print("  4. ❌ Salir")
    
    while True:
        seleccion = input("\n📝 Selecciona una opción (1-4): ").strip()
        if seleccion in ["1", "2", "3", "4"]:
            return seleccion
        print("❌ Opción inválida. Por favor, selecciona 1, 2, 3 o 4.")

def mostrar_busquedas_guardadas():
    """Muestra las búsquedas guardadas y permite seleccionar una"""
    busquedas = cargar_busquedas_guardadas()
    
    if not busquedas:
        print("\n📭 No hay búsquedas guardadas.")
        return None
    
    print("\n" + "=" * 60)
    print("📂 BÚSQUEDAS GUARDADAS")
    print("=" * 60)
    
    for i, (nombre, datos) in enumerate(busquedas.items(), 1):
        estado = datos.get('estado', 'No especificado')
        terminos = ', '.join(datos.get('terminos', []))
        dias = datos.get('filtro_dias', {})
        filtro_texto = f"{dias['dias_max']} días" if dias.get('activo') else "Sin filtro"
        print(f"\n  {i}. 📌 {nombre}")
        print(f"     Estado: {estado} | Términos: {terminos}")
        print(f"     Filtro: {filtro_texto}")
    
    print(f"\n  0. ↩️  Volver al menú principal")
    
    while True:
        seleccion = input("\n📝 Selecciona una búsqueda (número) o 0 para volver: ").strip()
        if seleccion == "0":
            return None
        try:
            idx = int(seleccion) - 1
            nombres = list(busquedas.keys())
            if 0 <= idx < len(nombres):
                nombre_seleccionado = nombres[idx]
                return busquedas[nombre_seleccionado]
            else:
                print("❌ Número fuera de rango.")
        except ValueError:
            print("❌ Debes ingresar un número válido.")

def administrar_busquedas():
    """Permite ver y eliminar búsquedas guardadas"""
    busquedas = cargar_busquedas_guardadas()
    
    if not busquedas:
        print("\n📭 No hay búsquedas guardadas para administrar.")
        return
    
    print("\n" + "=" * 60)
    print("🗑️  ADMINISTRAR BÚSQUEDAS GUARDADAS")
    print("=" * 60)
    
    nombres = list(busquedas.keys())
    for i, nombre in enumerate(nombres, 1):
        datos = busquedas[nombre]
        terminos = ', '.join(datos.get('terminos', []))
        print(f"\n  {i}. 📌 {nombre} ({terminos})")
    
    print(f"\n  0. ↩️  Volver al menú principal")
    
    while True:
        seleccion = input("\n📝 Selecciona una búsqueda para eliminar (número) o 0 para volver: ").strip()
        if seleccion == "0":
            return
        try:
            idx = int(seleccion) - 1
            if 0 <= idx < len(nombres):
                nombre_eliminar = nombres[idx]
                confirmar = input(f"¿Eliminar '{nombre_eliminar}'? (s/n): ").strip().lower()
                if confirmar == 's':
                    del busquedas[nombre_eliminar]
                    guardar_busquedas(busquedas)
                    print(f"✅ Búsqueda '{nombre_eliminar}' eliminada.")
                return
            else:
                print("❌ Número fuera de rango.")
        except ValueError:
            print("❌ Debes ingresar un número válido.")

def ofrecer_guardar_busqueda(estado, terminos, filtro_dias):
    """Ofrece guardar la búsqueda actual"""
    print("\n" + "=" * 60)
    print("💾 ¿GUARDAR ESTA BÚSQUEDA?")
    print("=" * 60)
    
    guardar = input("\n¿Deseas guardar esta búsqueda para usarla después? (s/n): ").strip().lower()
    
    if guardar == 's':
        nombre = input("📝 Ingresa un nombre para esta búsqueda: ").strip()
        
        if nombre:
            busquedas = cargar_busquedas_guardadas()
            busquedas[nombre] = {
                "estado": estado,
                "terminos": terminos,
                "filtro_dias": filtro_dias,
                "fecha_guardado": datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            }
            guardar_busquedas(busquedas)
            print(f"✅ Búsqueda '{nombre}' guardada correctamente.")
        else:
            print("❌ No se guardó la búsqueda (nombre vacío).")

def mostrar_menu_estados():
    """Muestra el menú de estados disponibles y permite seleccionar"""
    print("\n" + "=" * 60)
    print("📌 SELECCIÓN DE ESTADO DE LICITACIONES")
    print("=" * 60)
    
    for key, value in ESTADOS_VALIDOS.items():
        print(f"  {key}. {value.capitalize()}")
    
    while True:
        seleccion = input("\n📝 Selecciona el número del estado (ej: 1 para 'activas'): ").strip()
        
        if seleccion in ESTADOS_VALIDOS:
            estado_seleccionado = ESTADOS_VALIDOS[seleccion]
            print(f"✅ Estado seleccionado: {estado_seleccionado.capitalize()}")
            return estado_seleccionado
        else:
            print("❌ Opción inválida. Por favor, selecciona un número del 1 al 7.")

def solicitar_terminos_busqueda():
    """
    Solicita al usuario uno o múltiples términos de búsqueda.
    Retorna una lista de términos.
    """
    print("\n" + "=" * 60)
    print("🔍 BÚSQUEDA DE LICITACIONES - MERCADO PÚBLICO")
    print("=" * 60)
    
    print("\n📝 Puedes buscar:")
    print("  • Un solo término: 'neumático'")
    print("  • Múltiples términos: 'neumático, servicio, consultoría'")
    print("  • Los términos se buscan en el nombre de la licitación")
    
    while True:
        entrada = input("\n📝 Ingresa el/los término(s) de búsqueda: ").strip()
        
        if not entrada:
            print("❌ La entrada no puede estar vacía. Intenta nuevamente.")
            continue
        
        # Dividir por comas y limpiar espacios
        terminos = [t.strip() for t in entrada.split(',') if t.strip()]
        
        if not terminos:
            print("❌ No se encontraron términos válidos. Intenta nuevamente.")
            continue
        
        terminos_formateados = ["'" + t + "'" for t in terminos]
        print(f"\n🔎 Términos a buscar: {', '.join(terminos_formateados)}")
        confirmar = input("¿Es correcto? (s/n): ").strip().lower()
        
        if confirmar == 's':
            return terminos
        else:
            print("Reintentando...")

def solicitar_filtro_dias_cierre():
    """
    Solicita al usuario si desea filtrar por días de cierre.
    Retorna un diccionario con 'activo' (bool) y 'dias_max' (int o None).
    """
    print("\n" + "=" * 60)
    print("📅 FILTRO POR FECHA DE CIERRE")
    print("=" * 60)
    
    print("\n📝 Opciones:")
    print("  • 0: No filtrar por fecha de cierre (mostrar todas)")
    print("  • N: Filtrar licitaciones que cierran en los próximos N días")
    print("\n💡 Ejemplo: '7' mostrará solo licitaciones que cierran en la próxima semana")
    
    while True:
        entrada = input("\n📝 Ingresa el número de días (0 para no filtrar): ").strip()
        
        if not entrada:
            print("❌ La entrada no puede estar vacía. Intenta nuevamente.")
            continue
        
        try:
            dias = int(entrada)
            if dias < 0:
                print("❌ El número debe ser 0 o positivo. Intenta nuevamente.")
                continue
            
            if dias == 0:
                print("✅ No se aplicará filtro por fecha de cierre")
                return {"activo": False, "dias_max": None}
            else:
                print(f"✅ Se filtrarán licitaciones que cierran en los próximos {dias} días")
                return {"activo": True, "dias_max": dias}
        except ValueError:
            print("❌ Debes ingresar un número válido. Intenta nuevamente.")

def peticion_con_reintentos(url, params, descripcion=""):
    """Realiza una petición GET con reintentos"""
    for intento in range(1, MAX_REINTENTOS + 1):
        try:
            response = requests.get(url, params=params, timeout=30)
            if response.status_code == 200:
                return response
            elif response.status_code == 500 and intento < MAX_REINTENTOS:
                tiempo_espera = TIEMPO_ESPERA_BASE ** intento
                print(f"  ⚠️ Error 500 en {descripcion} (intento {intento}/{MAX_REINTENTOS}). Reintentando en {tiempo_espera}s...")
                time.sleep(tiempo_espera)
            else:
                return None
        except Exception as e:
            if intento < MAX_REINTENTOS:
                tiempo_espera = TIEMPO_ESPERA_BASE ** intento
                print(f"  ⚠️ Excepción en {descripcion}: {e}. Reintentando...")
                time.sleep(tiempo_espera)
            else:
                return None
    return None

def obtener_todas_por_estado(estado):
    """
    Obtiene TODAS las licitaciones de un estado específico.
    Detecta cuando empiezan a repetirse los datos.
    """
    todas_licitaciones = []
    codigos_vistos = set()
    pagina = 1
    repeticiones_consecutivas = 0
    MAX_REPETICIONES = 3
    
    print(f"\n📡 Obteniendo listado completo de licitaciones {estado}...")
    print(f"   (Esto debería tomar aprox. 2-3 minutos)")
    
    while repeticiones_consecutivas < MAX_REPETICIONES:
        params = {
            "estado": estado,
            "pagina": pagina,
            "ticket": TICKET
        }
        
        response = peticion_con_reintentos(
            "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json",
            params,
            f"página {pagina} ({estado})"
        )
        
        if not response:
            print(f"  ⚠️ Error en página {pagina}, intentando continuar...")
            pagina += 1
            continue
        
        try:
            data = response.json()
            listado = data.get("Listado", [])
            
            if not listado:
                print(f"  📦 Página {pagina} vacía. Proceso completado.")
                break
            
            nuevos_en_pagina = 0
            for lic in listado:
                codigo = lic.get("CodigoExterno")
                if codigo and codigo not in codigos_vistos:
                    codigos_vistos.add(codigo)
                    todas_licitaciones.append(lic)
                    nuevos_en_pagina += 1
            
            print(f"  📄 Página {pagina}: {len(listado)} licitaciones ({nuevos_en_pagina} nuevas, Total: {len(todas_licitaciones)})")
            
            if nuevos_en_pagina == 0:
                repeticiones_consecutivas += 1
                print(f"     ↪ Página con datos repetidos ({repeticiones_consecutivas}/{MAX_REPETICIONES})")
            else:
                repeticiones_consecutivas = 0
            
            pagina += 1
            time.sleep(0.3)
            
        except Exception as e:
            print(f"  Error procesando página {pagina}: {e}")
            pagina += 1
            continue
    
    print(f"\n✅ Proceso completado después de {pagina-1} páginas")
    print(f"✅ Total de licitaciones {estado} ÚNICAS: {len(todas_licitaciones)}")
    return todas_licitaciones

def filtrar_por_terminos(licitaciones, terminos, filtro_dias=None):
    """
    Filtra licitaciones cuyo nombre contenga ALGUNO de los términos proporcionados.
    Opcionalmente filtra por días de cierre.
    Retorna lista de coincidencias con el término que activó la coincidencia.
    """
    terminos_lower = [t.casefold() for t in terminos]
    coincidencias = []

    for lic in licitaciones:
        nombre = lic.get("Nombre", "").casefold()
        dias_cierre = lic.get("DiasCierreLicitacion")

        # Verificar cada término
        for termino in terminos_lower:
            if termino in nombre:
                # Si hay filtro de días, verificar que esté dentro del rango
                if filtro_dias and filtro_dias["activo"]:
                    if dias_cierre is None or dias_cierre < 0 or dias_cierre > filtro_dias["dias_max"]:
                        continue  # Saltar esta licitación si no cumple el filtro de días
                
                coincidencias.append({
                    "codigo": lic.get("CodigoExterno"),
                    "nombre": lic.get("Nombre"),
                    "termino_coincidente": termino,  # Guardamos qué término coincidió
                    "dias_cierre": dias_cierre
                })
                break  # Evitar duplicados si múltiples términos coinciden
    
    # Resumen por término
    print(f"\n🔍 Resumen de coincidencias:")
    for termino in terminos:
        count = sum(1 for c in coincidencias if c["termino_coincidente"] == termino.casefold())
        print(f"   • '{termino}': {count} coincidencias")
    
    # Mostrar distribución por días de cierre si se aplicó filtro
    if filtro_dias and filtro_dias["activo"]:
        print(f"\n📅 Filtro aplicado: {filtro_dias['dias_max']} días máximo de cierre")
    
    print(f"\n📊 Total de licitaciones únicas encontradas: {len(coincidencias)}")
    return coincidencias

def obtener_detalle_completo(codigo):
    """Obtiene el detalle completo de UNA licitación"""
    params = {"codigo": codigo, "ticket": TICKET}
    response = peticion_con_reintentos(
        "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json",
        params,
        f"código {codigo}"
    )
    if response:
        try:
            data = response.json()
            return data.get("Listado", [None])[0]
        except:
            return None
    return None

def extraer_campos(licitacion_detalle, termino_coincidente=""):
    """Extrae los campos requeridos, incluyendo el término que coincidió"""
    if not licitacion_detalle:
        return None
    return {
        "CodigoExterno": licitacion_detalle.get("CodigoExterno", ""),
        "Nombre": licitacion_detalle.get("Nombre", ""),
        "Termino_Coincidente": termino_coincidente,
        "FechaInicio": licitacion_detalle.get("Fechas", {}).get("FechaInicio", ""),
        "FechaCierre": licitacion_detalle.get("Fechas", {}).get("FechaCierre", ""),
        "DiasCierreLicitacion": licitacion_detalle.get("DiasCierreLicitacion", ""),
        "FechaAdjudicacion": licitacion_detalle.get("Fechas", {}).get("FechaAdjudicacion", ""),
        "MontoEstimado": licitacion_detalle.get("MontoEstimado", ""),
        "Descripcion": licitacion_detalle.get("Descripcion", ""),
        "RegionUnidad": licitacion_detalle.get("Comprador", {}).get("RegionUnidad", ""),
        "NombreOrganismo": licitacion_detalle.get("Comprador", {}).get("NombreOrganismo", "")
    }

def generar_nombre_archivo(terminos, estado):
    """Genera un nombre de archivo basado en los términos, estado, fecha y hora"""
    # Crear un identificador con los primeros términos
    if len(terminos) == 1:
        termino_limpio = "".join(c for c in terminos[0] if c.isalnum() or c in (' ', '-', '_')).rstrip()
        termino_limpio = termino_limpio.replace(' ', '_')[:30]
        nombre_base = f"{estado}_{termino_limpio}"
    else:
        nombre_base = f"{estado}_multiples_{len(terminos)}terminos"
    
    fecha_hora = datetime.now().strftime('%Y%m%d_%H%M%S')
    return f"licitaciones_{nombre_base}_{fecha_hora}.csv"

def guardar_resumen(terminos, estado, total_activas, coincidencias, exitosas, fallidas, archivo, filtro_dias=None):
    """Guarda un archivo de resumen con estadísticas de la búsqueda"""
    resumen_archivo = archivo.replace('.csv', '_resumen.txt')
    
    with open(resumen_archivo, 'w', encoding='utf-8') as f:
        f.write("=" * 60 + "\n")
        f.write("📊 RESUMEN DE BÚSQUEDA DE LICITACIONES\n")
        f.write("=" * 60 + "\n\n")
        f.write(f"📅 Fecha y hora: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
        f.write(f"📌 Estado consultado: {estado.capitalize()}\n")
        f.write(f"🔍 Términos buscados: {', '.join(terminos)}\n")
        if filtro_dias and filtro_dias["activo"]:
            f.write(f"📅 Filtro de cierre: {filtro_dias['dias_max']} días máximo\n")
        else:
            f.write(f"📅 Filtro de cierre: Sin filtro\n")
        f.write("\n")
        
        f.write("📈 ESTADÍSTICAS:\n")
        f.write("-" * 40 + "\n")
        f.write(f"✅ Total licitaciones {estado}: {total_activas}\n")
        f.write(f"🔎 Coincidencias encontradas: {len(coincidencias)}\n")
        f.write(f"📝 Detalles exitosos guardados: {exitosas}\n")
        f.write(f"⚠️ Detalles fallidos: {fallidas}\n\n")
        
        f.write("📋 DETALLE POR TÉRMINO:\n")
        f.write("-" * 40 + "\n")
        for termino in terminos:
            count = sum(1 for c in coincidencias if c["termino_coincidente"] == termino.casefold())
            f.write(f"   • '{termino}': {count} coincidencias\n")
        
        f.write("\n💾 Archivo generado:\n")
        f.write(f"   • CSV: {archivo}\n")
        f.write(f"   • Este resumen: {resumen_archivo}\n")
        f.write("=" * 60 + "\n")
    
    print(f"\n📄 Resumen guardado en: {resumen_archivo}")

def ejecutar_busqueda(estado_seleccionado, terminos_busqueda, filtro_dias):
    """Ejecuta el proceso completo de búsqueda"""
    try:
        # Generar nombre de archivo y carpeta de resultados
        CARPETA_RESULTADOS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "Resultados consulta")
        os.makedirs(CARPETA_RESULTADOS, exist_ok=True)
        ARCHIVO_CSV = os.path.join(CARPETA_RESULTADOS, generar_nombre_archivo(terminos_busqueda, estado_seleccionado))
        
        print("\n" + "=" * 60)
        print("🚀 INICIANDO PROCESO DE BÚSQUEDA")
        print("=" * 60)
        print(f"📌 Estado: {estado_seleccionado.capitalize()}")
        print(f"📝 Términos: {', '.join(terminos_busqueda)}")
        if filtro_dias and filtro_dias["activo"]:
            print(f"📅 Filtro: {filtro_dias['dias_max']} días máximo de cierre")
        print(f"💾 Archivo de salida: {ARCHIVO_CSV}")
        print("-" * 60)
        
        # Obtener TODAS las licitaciones del estado seleccionado
        todas_licitaciones = obtener_todas_por_estado(estado_seleccionado)
        
        if not todas_licitaciones:
            print(f"❌ No se pudo obtener el listado de licitaciones {estado_seleccionado}.")
            return False
        
        # Filtrar por múltiples términos
        coincidencias = filtrar_por_terminos(todas_licitaciones, terminos_busqueda, filtro_dias)
        
        if not coincidencias:
            print(f"\n❌ No se encontraron licitaciones con los términos especificados.")
            ofrecer_guardar_busqueda(estado_seleccionado, terminos_busqueda, filtro_dias)
            return False
        
        # Obtener detalles SOLO de las coincidencias
        print(f"\n📥 Obteniendo detalles completos de {len(coincidencias)} licitaciones...")
        print("   (Esto tomará aproximadamente 1-2 minutos por cada 100 licitaciones)")
        
        with open(ARCHIVO_CSV, 'w', newline='', encoding='utf-8-sig') as csvfile:
            fieldnames = ["CodigoExterno", "Nombre", "Termino_Coincidente", "FechaInicio", 
                          "FechaCierre", "DiasCierreLicitacion", "FechaAdjudicacion", 
                          "MontoEstimado", "Descripcion", "RegionUnidad", "NombreOrganismo"]
            writer = csv.DictWriter(csvfile, fieldnames=fieldnames)
            writer.writeheader()
            
            exitosas = 0
            fallidas = 0
            
            for idx, item in enumerate(coincidencias, 1):
                codigo = item["codigo"]
                termino_coincidente = item["termino_coincidente"]
                print(f"  {idx}/{len(coincidencias)}: Procesando {codigo} (coincide con '{termino_coincidente}')...")
                
                detalle = obtener_detalle_completo(codigo)
                
                if detalle:
                    campos = extraer_campos(detalle, termino_coincidente)
                    if campos:
                        writer.writerow(campos)
                        exitosas += 1
                        print(f"    ✅ Datos guardados")
                else:
                    fallidas += 1
                    print(f"    ❌ No se pudo obtener detalle")
                
                time.sleep(0.5)
        
        # Guardar resumen
        guardar_resumen(
            terminos_busqueda, 
            estado_seleccionado, 
            len(todas_licitaciones), 
            coincidencias, 
            exitosas, 
            fallidas, 
            ARCHIVO_CSV,
            filtro_dias
        )
        
        # RESUMEN FINAL
        print("\n" + "=" * 60)
        print("📊 RESUMEN FINAL")
        print("=" * 60)
        print(f"📌 Estado consultado: {estado_seleccionado.capitalize()}")
        print(f"📝 Términos buscados: {', '.join(terminos_busqueda)}")
        print(f"✅ Licitaciones {estado_seleccionado} únicas: {len(todas_licitaciones)}")
        print(f"🔍 Coincidencias encontradas: {len(coincidencias)}")
        print(f"📝 Detalles exitosos guardados: {exitosas}")
        print(f"⚠️ Detalles fallidos: {fallidas}")
        print(f"💾 Archivo generado: {ARCHIVO_CSV}")
        
        ruta_completa = os.path.abspath(ARCHIVO_CSV)
        print(f"📁 Ruta completa: {ruta_completa}")
        print("=" * 60)
        
        # Ofrecer guardar la búsqueda
        ofrecer_guardar_busqueda(estado_seleccionado, terminos_busqueda, filtro_dias)
        
        return True
        
    except KeyboardInterrupt:
        print("\n\n⚠️  Proceso interrumpido por el usuario.")
        return False
    except Exception as e:
        print(f"\n❌ Error inesperado: {e}")
        import traceback
        traceback.print_exc()
        return False

def main():
    """Función principal con menú interactivo"""
    while True:
        opcion = mostrar_menu_principal()
        
        if opcion == "4":  # Salir
            print("\n👋 ¡Hasta luego!")
            break
        
        elif opcion == "3":  # Administrar búsquedas
            administrar_busquedas()
        
        elif opcion == "2":  # Usar búsqueda guardada
            busqueda = mostrar_busquedas_guardadas()
            if busqueda:
                estado = busqueda.get('estado')
                terminos = busqueda.get('terminos', [])
                filtro_dias = busqueda.get('filtro_dias', {'activo': False, 'dias_max': None})
                ejecutar_busqueda(estado, terminos, filtro_dias)
        
        elif opcion == "1":  # Nueva búsqueda
            # PASO 1: Seleccionar estado
            estado_seleccionado = mostrar_menu_estados()
            
            # PASO 2: Solicitar términos de búsqueda
            terminos_busqueda = solicitar_terminos_busqueda()
            
            # PASO 3: Solicitar filtro por días de cierre
            filtro_dias = solicitar_filtro_dias_cierre()
            
            # Ejecutar la búsqueda
            ejecutar_busqueda(estado_seleccionado, terminos_busqueda, filtro_dias)
        
        # Preguntar si desea continuar
        continuar = input("\n¿Deseas realizar otra búsqueda? (s/n): ").strip().lower()
        if continuar != 's':
            print("\n👋 ¡Hasta luego!")
            break

if __name__ == "__main__":
    main()
