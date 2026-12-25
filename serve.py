"""Starts the game: python serve.py, then open the address it prints. Phones on the same Wi-Fi can use the second one."""
import http.server, socket, os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webp': 'image/webp', '.bin': 'application/octet-stream'}
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, *a): pass
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5200
lan = '--lan' in sys.argv
s = http.server.ThreadingHTTPServer(('0.0.0.0' if lan else '127.0.0.1', port), H)
print(f'On this laptop: http://localhost:{port}/')
if lan:
    c = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); c.connect(('10.255.255.255', 1)); print(f'On your phone:  http://{c.getsockname()[0]}:{port}/')
s.serve_forever()
