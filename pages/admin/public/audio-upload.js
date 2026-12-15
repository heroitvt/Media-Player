// XHR exposes real upload progress, unlike fetch/FormData.
export function uploadAudio({url,token,file,signal,onProgress=()=>{},createXHR=()=>new XMLHttpRequest(),stallTimeoutMs=60000}) {
 return new Promise((resolve,reject)=>{
  const xhr=createXHR();let timer,finished=false,stalled=false;
  const finish=(error,data)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):resolve(data);};
  const abort=()=>xhr.abort();
  const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{stalled=true;xhr.abort();},stallTimeoutMs);};
  xhr.open('POST',url);xhr.setRequestHeader('Authorization',`Bearer ${token}`);xhr.timeout=10*60*1000;
  xhr.upload.onprogress=event=>{arm();onProgress({phase:'uploading',loaded:event.loaded,total:event.lengthComputable?event.total:null});};
  xhr.upload.onload=()=>{arm();onProgress({phase:'processing'});};
  xhr.onload=()=>{
   let data;try{data=JSON.parse(xhr.responseText);}catch{finish(Error('Máy chủ trả về dữ liệu không hợp lệ. Vui lòng tải lại thư viện để kiểm tra file.'));return;}
   if(xhr.status<200||xhr.status>=300){const error=Error(data.error||`Tải lên thất bại (${xhr.status}).`);error.status=xhr.status;finish(error);return;}
   if(!data.track?.id||!data.track?.src){finish(Error('Chưa nhận được xác nhận lưu file từ máy chủ.'));return;}
   finish(null,data);
  };
  xhr.onerror=()=>finish(Error('Mất kết nối khi tải file. Kiểm tra mạng rồi chọn file để thử lại.'));
  xhr.ontimeout=()=>finish(Error('Tải file quá thời gian cho phép. Tải lại thư viện để kiểm tra rồi thử lại.'));
  xhr.onabort=()=>finish(stalled?Error('Không có tiến triển trong 60 giây. Tải lại thư viện để kiểm tra file rồi thử lại.'):new DOMException('Đã dừng tải lên.','AbortError'));
  if(signal?.aborted){finish(new DOMException('Đã dừng tải lên.','AbortError'));return;}
  signal?.addEventListener('abort',abort,{once:true});
  const form=new FormData();form.append('file',file);
  try{arm();xhr.send(form);}catch(error){finish(error);}
 });
}
