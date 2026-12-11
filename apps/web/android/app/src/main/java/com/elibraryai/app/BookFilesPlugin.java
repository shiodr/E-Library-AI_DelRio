package com.elibraryai.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "BookFiles")
public class BookFilesPlugin extends Plugin {
    private byte[] pendingPdf;

    @PluginMethod
    public synchronized void savePdf(PluginCall call) {
        if (pendingPdf != null) {
            call.reject("A book save is already open.");
            return;
        }
        String filename = call.getString("filename", "");
        String encoded = call.getString("base64", "");
        if (!filename.matches("[a-zA-Z0-9_-]{1,80}\\.pdf")
                || !encoded.startsWith("JVBERi0") || encoded.length() > 6_000_000) {
            call.reject("Invalid book file.");
            return;
        }
        try {
            pendingPdf = Base64.decode(encoded, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            call.reject("Invalid book file.");
            return;
        }
        // Capacitor serializes call options when the picker pauses the activity.
        call.getData().remove("base64");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/pdf")
                .putExtra(Intent.EXTRA_TITLE, filename);
        try {
            startActivityForResult(call, intent, "writePdf");
        } catch (RuntimeException error) {
            pendingPdf = null;
            call.reject("Unable to open the Android file picker.");
        }
    }

    @ActivityCallback
    private synchronized void writePdf(PluginCall call, ActivityResult result) {
        byte[] pdf = pendingPdf;
        pendingPdf = null;
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        if (pdf == null) {
            call.reject("The save was interrupted. Download the book again.");
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(data.getData())) {
            if (output == null) throw new IOException("Document destination unavailable.");
            output.write(pdf);
        } catch (IOException | SecurityException error) {
            call.reject("Unable to save the PDF.");
            return;
        }
        call.resolve(new JSObject().put("saved", true));
    }

    private File readerCacheFile(String bookId) {
        if (bookId == null || !bookId.matches("[a-zA-Z0-9_-]{1,80}")) {
            throw new IllegalArgumentException("Invalid book identifier.");
        }
        return new File(getContext().getCacheDir(), "reader-" + bookId + ".pdf");
    }

    @PluginMethod
    public synchronized void openPdfReader(PluginCall call) {
        String bookId = call.getString("bookId", "");
        String encoded = call.getString("base64", "");
        if (!encoded.startsWith("JVBERi0") || encoded.length() > 6_000_000) {
            call.reject("Invalid book file.");
            return;
        }
        File target;
        byte[] pdf;
        try {
            target = readerCacheFile(bookId);
            pdf = Base64.decode(encoded, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            call.reject("Invalid book file.");
            return;
        }
        try (FileOutputStream out = new FileOutputStream(target)) {
            out.write(pdf);
        } catch (IOException error) {
            call.reject("Unable to prepare the PDF reader.");
            return;
        }
        try (ParcelFileDescriptor pfd = ParcelFileDescriptor.open(target, ParcelFileDescriptor.MODE_READ_ONLY);
             PdfRenderer renderer = new PdfRenderer(pfd)) {
            call.resolve(new JSObject().put("pageCount", renderer.getPageCount()));
        } catch (IOException | SecurityException error) {
            target.delete();
            call.reject("Unable to open the PDF file.");
        }
    }

    @PluginMethod
    public synchronized void renderPdfPage(PluginCall call) {
        String bookId = call.getString("bookId", "");
        int pageIndex = call.getInt("pageIndex", 0);
        int requestedWidth = call.getInt("width", 960);
        int width = Math.max(320, Math.min(requestedWidth, 1600));
        File target;
        try {
            target = readerCacheFile(bookId);
        } catch (IllegalArgumentException error) {
            call.reject("Invalid book identifier.");
            return;
        }
        if (!target.isFile()) {
            call.reject("PDF reader session not initialized.");
            return;
        }
        Bitmap bitmap = null;
        try (ParcelFileDescriptor pfd = ParcelFileDescriptor.open(target, ParcelFileDescriptor.MODE_READ_ONLY);
             PdfRenderer renderer = new PdfRenderer(pfd)) {
            int pageCount = renderer.getPageCount();
            if (pageIndex < 0 || pageIndex >= pageCount) {
                call.reject("Page out of range.");
                return;
            }
            try (PdfRenderer.Page page = renderer.openPage(pageIndex)) {
                int height = Math.max(1, Math.round(width * ((float) page.getHeight() / page.getWidth())));
                bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bitmap);
                canvas.drawColor(Color.WHITE);
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            }
            ByteArrayOutputStream stream = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 95, stream);
            String dataUrl = "data:image/png;base64," + Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP);
            call.resolve(new JSObject()
                    .put("dataUrl", dataUrl)
                    .put("pageCount", pageCount)
                    .put("pageIndex", pageIndex));
        } catch (IOException | SecurityException error) {
            call.reject("Unable to render PDF page.");
        } finally {
            if (bitmap != null) bitmap.recycle();
        }
    }

    @PluginMethod
    public synchronized void closePdfReader(PluginCall call) {
        try {
            File target = readerCacheFile(call.getString("bookId", ""));
            target.delete();
        } catch (IllegalArgumentException ignored) { /* Nothing to clean up for invalid IDs. */ }
        call.resolve();
    }
}
