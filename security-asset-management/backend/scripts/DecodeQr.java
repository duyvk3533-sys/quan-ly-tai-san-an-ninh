import java.awt.image.BufferedImage;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import javax.imageio.ImageIO;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

/** Decode actual HTTP PNG output without requiring a separate Python image dependency. */
public class DecodeQr {
    public static void main(String[] args) throws Exception {
        if (args.length != 1) {
            throw new IllegalArgumentException("Expected one PNG file path");
        }
        BufferedImage image = ImageIO.read(Path.of(args[0]).toFile());
        if (image == null) {
            throw new IllegalArgumentException("Input is not a readable image");
        }
        int width = image.getWidth();
        int height = image.getHeight();
        int[] pixels = image.getRGB(0, 0, width, height, null, 0, width);
        var source = new RGBLuminanceSource(width, height, pixels);
        var bitmap = new BinaryBitmap(new HybridBinarizer(source));
        String payload = new QRCodeReader().decode(bitmap).getText();
        System.out.write(payload.getBytes(StandardCharsets.UTF_8));
    }
}
