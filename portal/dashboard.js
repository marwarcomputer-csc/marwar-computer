// Interactive customer modules: wallet read-only, service requests and print orders.
(async function(){
  const root=document.getElementById('portalModules');
  if(!root || !window.supabase) return;
  const client=window.supabase.createClient('https://kyzewvwfqtcsgfsnhuhm.supabase.co','sb_publishable_J1mCSKF7wzSGdihIph6ENA_ZfbEpeQW');
  const {data:{session}}=await client.auth.getSession();
  if(!session) return;
  const user=session.user;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n||0));
  const statusText=s=>({received:'प्राप्त',in_progress:'काम जारी',completed:'पूरा',rejected:'अस्वीकृत',cancelled:'रद्द'}[s]||s||'प्राप्त');
  const {data:profile,error:profileError}=await client.from('portal_profiles').select('display_name,role,requested_role,approval_status').eq('user_id',user.id).maybeSingle();
  const {data:wallet}=await client.from('portal_wallet_accounts').select('id,currency,status').eq('user_id',user.id).maybeSingle();
  const name=(profile&&profile.display_name)||user.user_metadata?.full_name||user.email||'ग्राहक';
  const role=profile?.role==='admin'?'एडमिन':profile?.role==='operator'?'ऑपरेटर':'ग्राहक';
  const approval=profile?.approval_status==='pending'?'ऑपरेटर अनुरोध मंजूरी के लिए लंबित':profile?.approval_status==='blocked'?'अकाउंट फिलहाल रोक दिया गया है':'अकाउंट सक्रिय';
  let balance=0, txRows=[];
  if(wallet?.id){
    const {data:tx}=await client.from('portal_wallet_transactions').select('amount,transaction_type,description,status,created_at').eq('wallet_account_id',wallet.id).order('created_at',{ascending:false}).limit(15);
    txRows=tx||[];
    balance=txRows.filter(t=>t.status==='posted').reduce((sum,t)=>sum+(t.transaction_type==='credit'||t.transaction_type==='refund'?Math.abs(Number(t.amount)):t.transaction_type==='debit'?-Math.abs(Number(t.amount)):Number(t.amount)),0);
  }
  root.innerHTML=`
    <div class="panel" style="margin-top:16px"><h2>मेरा अकाउंट</h2><p class="muted">${esc(name)} • ${role} • ${approval}</p></div>
    <div class="module-grid">
      <div class="module-card"><h3>मेरा वॉलेट</h3><p>वॉलेट की उपलब्ध स्थिति और दर्ज लेन-देन देखें।</p><button type="button" data-open="wallet">वॉलेट खोलें</button></div>
      <div class="module-card"><h3>सेवा अनुरोध</h3><p>CSC सेवा के लिए नया अनुरोध भेजें और उसकी स्थिति देखें।</p><button type="button" data-open="service">सेवा अनुरोध खोलें</button></div>
      <div class="module-card"><h3>प्रिंट ऑर्डर</h3><p>PVC कार्ड, Farmer ID और अन्य प्रिंट के ऑर्डर भेजें।</p><button type="button" data-open="print">प्रिंट ऑर्डर खोलें</button></div>
    </div>
    <div id="moduleContent" aria-live="polite"></div>
    ${profileError?'<p class="module-message">प्रोफाइल जानकारी लोड नहीं हो सकी। यदि SQL सेटअप अभी नहीं किया है तो portal/schema.sql चलाएँ।</p>':''}
  `;
  const panel=document.getElementById('moduleContent');
  async function walletView(){
    const ledger=txRows.length?txRows.map(t=>`<div class="module-row"><b>${esc(t.description||t.transaction_type)}</b><br>${esc(new Date(t.created_at).toLocaleString('hi-IN'))} • ${esc(t.status)} <span style="float:right">${money(t.transaction_type==='debit'?-Math.abs(Number(t.amount)):t.amount)}</span></div>`).join(''):'<p class="muted">अभी कोई लेन-देन दर्ज नहीं है।</p>';
    panel.innerHTML=`<section class="module-panel"><h3>मेरा वॉलेट</h3><div class="module-row"><b>वॉलेट स्थिति:</b> ${esc(wallet?.status==='active'?'सक्रिय':wallet?.status==='frozen'?'अस्थायी रूप से बंद':'सक्रियण लंबित')}<br><b>उपलब्ध बैलेंस:</b> ${money(balance)} ${esc(wallet?.currency||'INR')}</div><p class="muted">यहाँ केवल डेटाबेस में दर्ज और सत्यापित लेन-देन दिखते हैं। ऑनलाइन भुगतान/टॉप-अप अभी चालू नहीं है।</p><h3>हाल के लेन-देन</h3><div class="module-list">${ledger}</div></section>`;
  }
  async function serviceView(){
    panel.innerHTML=`<section class="module-panel"><h3>नया CSC सेवा अनुरोध</h3><form id="serviceForm"><label>सेवा चुनें</label><select name="service_name" required><option value="">सेवा चुनें</option><option>जन आधार सेवा</option><option>राशन कार्ड सेवा</option><option>आधार संबंधित सेवा</option><option>सरकारी योजना आवेदन</option><option>अन्य CSC सेवा</option></select><label>आवेदन का विवरण</label><textarea name="details" required maxlength="2000" placeholder="किस सेवा के लिए आवेदन करना है, विवरण लिखें"></textarea><button class="action-btn" type="submit">अनुरोध भेजें</button><p class="module-message" id="serviceMsg"></p></form><h3 style="margin-top:22px">मेरे अनुरोध</h3><div id="serviceList" class="module-list">लोड हो रहा है...</div></section>`;
    await loadServices();
    document.getElementById('serviceForm').addEventListener('submit',async e=>{
      e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const msg=document.getElementById('serviceMsg');const btn=form.querySelector('button');btn.disabled=true;msg.textContent='अनुरोध भेजा जा रहा है...';
      const {error}=await client.from('portal_service_requests').insert({user_id:user.id,service_name:data.get('service_name'),details:data.get('details')});
      btn.disabled=false;if(error){msg.textContent='त्रुटि: '+error.message;return;}msg.textContent='आपका अनुरोध सफलतापूर्वक दर्ज हो गया।';form.reset();await loadServices();
    });
  }
  async function loadServices(){
    const box=document.getElementById('serviceList');if(!box)return;
    const {data,error}=await client.from('portal_service_requests').select('tracking_id,service_name,details,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(30);
    if(error){box.textContent='रिकॉर्ड लोड नहीं हुए: '+error.message;return;}
    box.innerHTML=data?.length?data.map(x=>`<div class="module-row"><b>${esc(x.service_name)}</b> <span class="status-pill">${esc(statusText(x.status))}</span><br><span class="muted">ट्रैकिंग: ${esc(x.tracking_id)} • ${esc(new Date(x.created_at).toLocaleDateString('hi-IN'))}</span><br>${esc(x.details)}</div>`).join(''):'<p class="muted">अभी कोई सेवा अनुरोध नहीं है।</p>';
  }
  async function printView(){
    panel.innerHTML=`<section class="module-panel"><h3>नया प्रिंट ऑर्डर</h3><form id="printForm"><label>प्रिंट का प्रकार</label><select name="item_type" required><option value="">चुनें</option><option>PVC कार्ड</option><option>Farmer ID कार्ड</option><option>आधार PVC प्रिंट</option><option>अन्य प्रिंट</option></select><label>कितने कार्ड / कॉपी</label><input name="quantity" type="number" min="1" max="100" value="1" required><label>ऑर्डर का विवरण</label><textarea name="details" maxlength="2000" placeholder="नाम, कार्ड प्रकार, विशेष निर्देश आदि लिखें"></textarea><button class="action-btn" type="submit">ऑर्डर भेजें</button><p class="module-message" id="printMsg"></p></form><h3 style="margin-top:22px">मेरे प्रिंट ऑर्डर</h3><div id="printList" class="module-list">लोड हो रहा है...</div></section>`;
    await loadPrints();
    document.getElementById('printForm').addEventListener('submit',async e=>{
      e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const msg=document.getElementById('printMsg');const btn=form.querySelector('button');btn.disabled=true;msg.textContent='ऑर्डर भेजा जा रहा है...';
      const {error}=await client.from('portal_print_orders').insert({user_id:user.id,item_type:data.get('item_type'),quantity:Number(data.get('quantity')),details:data.get('details')||''});
      btn.disabled=false;if(error){msg.textContent='त्रुटि: '+error.message;return;}msg.textContent='आपका प्रिंट ऑर्डर दर्ज हो गया। कीमत और भुगतान की पुष्टि सेंटर से की जाएगी।';form.reset();await loadPrints();
    });
  }
  async function loadPrints(){
    const box=document.getElementById('printList');if(!box)return;
    const {data,error}=await client.from('portal_print_orders').select('order_number,item_type,quantity,details,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(30);
    if(error){box.textContent='ऑर्डर लोड नहीं हुए: '+error.message;return;}
    box.innerHTML=data?.length?data.map(x=>`<div class="module-row"><b>${esc(x.item_type)}</b> <span class="status-pill">${esc(statusText(x.status))}</span><br><span class="muted">ऑर्डर: ${esc(x.order_number)} • मात्रा: ${esc(x.quantity)} • ${esc(new Date(x.created_at).toLocaleDateString('hi-IN'))}</span><br>${esc(x.details||'कोई अतिरिक्त विवरण नहीं')}</div>`).join(''):'<p class="muted">अभी कोई प्रिंट ऑर्डर नहीं है।</p>';
  }
  root.querySelectorAll('[data-open]').forEach(btn=>btn.addEventListener('click',()=>{const key=btn.dataset.open;if(key==='wallet')walletView();if(key==='service')serviceView();if(key==='print')printView();}));
})();