package com.securityasset.qr;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Map;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Service;

@Service
public class QrCodeService {
    private static final int IMAGE_SIZE = 320;

    public byte[] png(String data) {
        try {
            BitMatrix matrix = new QRCodeWriter().encode(
                    data, BarcodeFormat.QR_CODE, IMAGE_SIZE, IMAGE_SIZE,
                    Map.of(EncodeHintType.CHARACTER_SET, "UTF-8",
                           EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M,
                           EncodeHintType.MARGIN, 4));
            BufferedImage image = new BufferedImage(
                    matrix.getWidth(), matrix.getHeight(), BufferedImage.TYPE_INT_RGB);
            for (int y = 0; y < matrix.getHeight(); y++) {
                for (int x = 0; x < matrix.getWidth(); x++) {
                    image.setRGB(x, y, matrix.get(x, y) ? 0x000000 : 0xFFFFFF);
                }
            }
            try (var output = new ByteArrayOutputStream()) {
                if (!ImageIO.write(image, "PNG", output)) {
                    throw new IOException("PNG encoder is unavailable");
                }
                return output.toByteArray();
            }
        } catch (WriterException | IOException exception) {
            throw new IllegalStateException("Không thể sinh ảnh QR cho tài sản.", exception);
        }
    }
}
