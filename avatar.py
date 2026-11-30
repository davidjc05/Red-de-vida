"""Foto de perfil: se recibe en base64, se recorta en cuadrado, se reduce a 256×256 y se guarda
como JPEG en base64 ("data:image/jpeg;base64,…"). Así ocupa unos 15 KB y se puede mandar dentro
de los datos del usuario sin necesitar un almacén de archivos aparte."""
import base64
import binascii
import io

from PIL import Image, ImageOps, UnidentifiedImageError

SIZE = 256
MAX_BYTES = 8 * 1024 * 1024  # 8 MB de foto original como máximo
Image.MAX_IMAGE_PIXELS = 40_000_000  # evita "bombas" de imagen enormes


def normalize(raw: str) -> str:
    if "," in raw[:100] and raw.lstrip().startswith("data:"):
        raw = raw.split(",", 1)[1]
    try:
        data = base64.b64decode(raw, validate=False)
    except (binascii.Error, ValueError):
        raise ValueError("La foto no es válida")
    if not data:
        raise ValueError("La foto está vacía")
    if len(data) > MAX_BYTES:
        raise ValueError("La foto es demasiado grande (máximo 8 MB)")
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)  # respeta el giro de las fotos del móvil
        img = ImageOps.fit(img.convert("RGB"), (SIZE, SIZE), Image.LANCZOS)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ValueError("No se pudo leer la foto. Prueba con otra en JPG o PNG.")
    out = io.BytesIO()
    img.save(out, "JPEG", quality=82, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()
