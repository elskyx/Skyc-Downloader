package com.skyc.downloader;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;
import org.junit.Test;

public class MediaFileTest {
    @Test
    public void everySignatureIsJudgedAsTheSharedTableSays() throws IOException {
        // Gradle runs unit tests from android/app.
        List<String> rows = Files.readAllLines(
                Paths.get("../../tests/fixtures/media-signatures.tsv"), StandardCharsets.UTF_8);
        assertTrue(rows.size() > 40);
        for (String row : rows.subList(1, rows.size())) {
            if (row.isEmpty()) continue;
            String[] cell = row.split("\t", -1);
            String result;
            try {
                result = MediaFile.check(decodeHex(cell[0]), cell[2], cell[3], cell[1]);
            } catch (IOException refused) {
                result = "REJECT";
            }
            assertEquals(row, cell[4], result);
        }
    }

    @Test
    public void onlyARealExtensionIsReplaced() {
        assertEquals("cover.png", MediaFile.withExtension("cover.jpg", "png"));
        assertEquals("cover.JPG", MediaFile.withExtension("cover.JPG", "jpg"));
        assertEquals("Vol. 2 final.mp4", MediaFile.withExtension("Vol. 2 final", "mp4"));
    }

    @Test
    public void aTakenNameGetsANumberAndTheFirstFileStays() throws IOException {
        File dir = Files.createTempDirectory("skyc").toFile();
        File first = MediaFile.reserve(dir, "Vol. 2 final.mp4");
        Files.write(first.toPath(), new byte[]{ 1 });
        assertEquals("Vol. 2 final (2).mp4", MediaFile.reserve(dir, "Vol. 2 final.mp4").getName());
        assertEquals("Vol. 2 final (3).mp4", MediaFile.reserve(dir, "Vol. 2 final.mp4").getName());
        assertEquals("notes", MediaFile.reserve(dir, "notes").getName());
        assertEquals("notes (2)", MediaFile.reserve(dir, "notes").getName());
        assertEquals(1, first.length());
    }

    private static byte[] decodeHex(String hex) {
        byte[] bytes = new byte[hex.length() / 2];
        for (int i = 0; i < bytes.length; i++) {
            bytes[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        }
        return bytes;
    }
}
