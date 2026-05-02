from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import psutil
import asyncio
import uvicorn

# Initialize FastAPI app
app = FastAPI()

# Enable CORS for all origins (adjust for production)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# WebSocket manager
class ConnectionManager:
    def __init__(self):
        self.active_connections = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

manager = ConnectionManager()

# WebSocket endpoint for live process updates
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            processes = []
            for proc in psutil.process_iter(attrs=["pid", "name", "cpu_percent", "memory_percent"]):
                try:
                    proc_info = proc.info
                    proc_info["priority"] = proc.nice()
                    processes.append(proc_info)
                except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                    pass
            await websocket.send_json({"processes": processes})
            await asyncio.sleep(2)
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# HTTP endpoint to terminate a process by PID
@app.post("/terminate")
async def terminate_process(request: Request):
    data = await request.json()
    pid = data.get("pid")
    print(f"Terminate request for PID: {pid}")  # Debug print
    if pid is None:
        return JSONResponse(content={"success": False, "message": "PID not provided"}, status_code=400)
    try:
        proc = psutil.Process(pid)
        proc.terminate()
        try:
            proc.wait(timeout=3)
            return {"success": True, "message": f"Process {pid} terminated."}
        except psutil.TimeoutExpired:
            proc.kill()
            return {"success": True, "message": f"Process {pid} force killed."}
    except psutil.NoSuchProcess:
        return JSONResponse(content={"success": False, "message": "Process does not exist."}, status_code=404)
    except psutil.AccessDenied:
        return JSONResponse(content={"success": False, "message": "Access denied."}, status_code=403)
    except Exception as e:
        print(f"Error terminating process: {e}")  # Debug print
        return JSONResponse(content={"success": False, "message": str(e)}, status_code=500)

if __name__ == "__main__":
    uvicorn.run("server:app", host="127.0.0.1", port=8000, reload=True)