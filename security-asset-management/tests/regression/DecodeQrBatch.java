import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import javax.imageio.ImageIO;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

/**
 * Giai ma toan bo anh QR (*.png) trong mot thu muc bang ZXing.
 * Moi dong ket qua: "<ten-file> OK <payload-base64>" hoac "<ten-file> ERR <loi>".
 * Payload duoc ma hoa Base64 de giu nguyen tieng Viet/ky tu dac biet qua console.
 */
public class DecodeQrBatch {
    public static void main(String[] args) throws Exception {
        if (args.length != 1) {
            throw new IllegalArgumentException("Usage: DecodeQrBatch <folder>");
        }
        File[] files = new File(args[0]).listFiles((dir, name) -> name.endsWith(".png"));
        if (files == null) {
            return;
        }
        Arrays.sort(files);
        for (File file : files) {
            String result;
            try {
                BufferedImage image = ImageIO.read(file);
                int width = image.getWidth();
                int height = image.getHeight();
                int[] pixels = image.getRGB(0, 0, width, height, null, 0, width);
                String text = new QRCodeReader().decode(new BinaryBitmap(
                        new HybridBinarizer(new RGBLuminanceSource(width, height, pixels)))).getText();
                result = "OK " + Base64.getEncoder().encodeToString(text.getBytes(StandardCharsets.UTF_8));
            } catch (Exception exception) {
                result = "ERR " + exception.getClass().getSimpleName();
            }
            System.out.println(file.getName() + " " + result);
        }
    }
}
