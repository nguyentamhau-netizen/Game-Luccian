$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://127.0.0.1:8123/")
$listener.Start()

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $requestPath = $context.Request.Url.AbsolutePath

        if ([string]::IsNullOrWhiteSpace($requestPath) -or $requestPath -eq "/") {
            $requestPath = "/index.html"
        }

        $safePath = $requestPath.TrimStart("/").Replace("/", "\")
        $filePath = Join-Path $root $safePath

        if (Test-Path $filePath -PathType Leaf) {
            $bytes = [System.IO.File]::ReadAllBytes($filePath)
            switch ([System.IO.Path]::GetExtension($filePath).ToLowerInvariant()) {
                ".html" { $context.Response.ContentType = "text/html; charset=utf-8" }
                ".css" { $context.Response.ContentType = "text/css; charset=utf-8" }
                ".js" { $context.Response.ContentType = "application/javascript; charset=utf-8" }
                default { $context.Response.ContentType = "application/octet-stream" }
            }

            $context.Response.StatusCode = 200
            $context.Response.ContentLength64 = $bytes.Length
            $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        }
        else {
            $bytes = [System.Text.Encoding]::UTF8.GetBytes("not found")
            $context.Response.StatusCode = 404
            $context.Response.ContentType = "text/plain; charset=utf-8"
            $context.Response.ContentLength64 = $bytes.Length
            $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        }

        $context.Response.OutputStream.Close()
    }
}
finally {
    $listener.Stop()
    $listener.Close()
}
