export async function saveVideoPlaylist(api,token,id,items){
 const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const saved=await fetch(`${api}/api/playlists/${encodeURIComponent(id)}/items`,{method:'PUT',headers,body:JSON.stringify({items:items.map(item=>({...item,startsAt:item.startsAt?new Date(item.startsAt).toISOString():null,expiresAt:item.expiresAt?new Date(item.expiresAt).toISOString():null}))})});
 if(!saved.ok){const data=await saved.json().catch(()=>({}));throw Error(data.error||'Không lưu được playlist. Chưa xuất bản thay đổi.');}
 const published=await fetch(`${api}/api/playlists/${encodeURIComponent(id)}/publish`,{method:'POST',headers});
 if(!published.ok){const data=await published.json().catch(()=>({}));throw Error(data.error||'Đã lưu bản chỉnh sửa nhưng chưa xuất bản được.');}
}
