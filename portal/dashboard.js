// Interactive customer modules. Called after login/session restoration.
window.initPortalModules = async function(user){
  const root=document.getElementById('portalModules');
  const client=window.portalSupabase;
  if(!root || !client || !user) return;
  root.innerHTML='<p class="muted">अकाउंट जानकारी लोड हो रही है...</p>';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n||0));
  const statusText=s=>({received:'प्राप्त',in_progress:'काम जारी',completed:'पूरा',rejected:'अस्वीकृत',cancelled:'रद्द'}[s]||s||'प्राप्त');
  // Never leave the dashboard stuck forever if a database request is slow.
  const withTimeout=(promise,label)=>Promise.race([
    promise,
    new Promise((_,reject)=>setTimeout(()=>reject(new Error(label+' में जवाब नहीं मिला। इंटरनेट जाँचकर दोबारा प्रयास करें।')),12000))
  ]);
  let profile=null, profileError=null, isAdmin=false, wallet=null;
  // Load independent account data together so one slow request cannot block both panels.
  const results=await Promise.allSettled([
    withTimeout(client.from('portal_profiles').select('display_name,role,requested_role,approval_status').eq('user_id',user.id).maybeSingle(),'प्रोफाइल'),
    withTimeout(client.rpc('portal_is_admin'),'एडमिन जाँच'),
    withTimeout(client.from('portal_wallet_accounts').select('id,currency,status').eq('user_id',user.id).maybeSingle(),'वॉलेट')
  ]);
  if(results[0].status==='fulfilled'){profile=results[0].value.data;profileError=results[0].value.error;}
  else profileError=results[0].reason;
  if(results[1].status==='fulfilled')isAdmin=!!results[1].value.data;
  else console.warn('Admin check:',results[1].reason);
  if(results[2].status==='fulfilled')wallet=results[2].value.data;
  else console.warn('Wallet load:',results[2].reason);
  const name=(profile&&profile.display_name)||user.user_metadata?.full_name||user.email||'ग्राहक';
  const role=profile?.role==='admin'?'एडमिन':profile?.role==='operator'?'ऑपरेटर':'ग्राहक';
  const approval=profile?.approval_status==='pending'?'ऑपरेटर अनुरोध मंजूरी के लिए लंबित':profile?.approval_status==='blocked'?'अकाउंट फिलहाल रोक दिया गया है':'अकाउंट सक्रिय';
  let txRows=[];
  if(wallet?.id){
    try {
      const result=await withTimeout(client.from('portal_wallet_transactions').select('amount,transaction_type,description,status,created_at').eq('wallet_account_id',wallet.id).order('created_at',{ascending:false}).limit(15),'वॉलेट लेन-देन');
      txRows=result.data||[];
    } catch(error) { console.warn('Wallet transactions:',error); }
  }
  root.innerHTML=`
    <div class="panel" style="margin-top:16px"><h2>मेरा अकाउंट</h2><p class="muted">${esc(name)} • ${role} • ${approval}</p></div>
    <section class="module-panel" style="margin-top:16px;border:2px solid #2563eb;background:linear-gradient(135deg,#eff6ff,#ffffff);text-align:center">
      <div style="font-size:28px;margin-bottom:6px">📋 🔎</div>
      <h2 style="margin:4px 0">PAN आवेदन की स्थिति जाँचें</h2>
      <p class="muted">Form 93 जमा करने के बाद अपने आवेदन की स्थिति, Acknowledgement नंबर और रसीद यहाँ अलग से देखें।</p>
      <button type="button" class="action-btn" data-open="pan-status">आवेदन की स्थिति जाँचें</button>
    </section>
    <div class="module-grid">
      <div class="module-card"><h3>मेरा वॉलेट</h3><p>वॉलेट की उपलब्ध स्थिति और दर्ज लेन-देन देखें।</p><button type="button" data-open="wallet">वॉलेट खोलें</button></div>
      <div class="module-card"><h3>नया PAN कार्ड (Form 93)</h3><p>भारतीय नागरिक के नए PAN आवेदन का फॉर्म भरें और दस्तावेज़ जमा करें।</p><button type="button" data-open="pan">PAN Form 93 खोलें</button></div><div class="module-card"><h3>सेवा अनुरोध</h3><p>अन्य CSC सेवाओं के लिए अनुरोध भेजें और स्थिति देखें।</p><button type="button" data-open="service">सेवा अनुरोध खोलें</button></div>
      <div class="module-card"><h3>प्रिंट ऑर्डर</h3><p>PVC कार्ड, Farmer ID और अन्य प्रिंट के ऑर्डर भेजें।</p><button type="button" data-open="print">प्रिंट ऑर्डर खोलें</button></div>
      <div class="module-card"><h3>अपॉइंटमेंट बुकिंग</h3><p>A to Z सेवाओं के लिए सेंटर आने का समय बुक करने का अनुरोध भेजें।</p><button type="button" data-open="appointment">अपॉइंटमेंट बुक करें — ₹30</button></div>
      <div class="module-card"><h3>खसरा / जमाबंदी / खेत का नक्शा</h3><p>अपनी जमीन की नकल या नक्शा प्राप्त करने के लिए आगे बढ़ें।</p><button type="button" data-open="land-record">नकल / नक्शा खोलें</button></div>
    </div>
    ${isAdmin?'<section class="module-panel"><h3>एडमिन पैनल</h3><p class="muted">यह सुविधा केवल अधिकृत एडमिन के लिए है।</p><button type="button" class="action-btn" id="openAdminPanel">एडमिन पैनल खोलें</button></section>':''}
    <div id="moduleContent" aria-live="polite"></div>
    ${profileError?'<p class="module-message">प्रोफाइल जानकारी लोड नहीं हो सकी। यदि SQL सेटअप अभी नहीं किया है तो portal/schema.sql चलाएँ।</p>':''}
  `;
  const panel=document.getElementById('moduleContent');
  async function loadRazorpayCheckout(){
    if(window.Razorpay) return true;
    return new Promise(resolve=>{
      const script=document.createElement('script');
      script.src='https://checkout.razorpay.com/v1/checkout.js';
      script.onload=()=>resolve(true);
      script.onerror=()=>resolve(false);
      document.head.appendChild(script);
    });
  }
  async function walletView(){
    const ledger=txRows.length?txRows.map(t=>`<div class="module-row"><b>${esc(t.description||t.transaction_type)}</b><br>${esc(new Date(t.created_at).toLocaleString('hi-IN'))} • ${esc(t.status)} <span style="float:right">${money(t.transaction_type==='debit'?-Math.abs(Number(t.amount)):t.amount)}</span></div>`).join(''):'<p class="muted">अभी कोई लेन-देन दर्ज नहीं है।</p>';
    const active=wallet?.status==='active';
    panel.innerHTML=`<section class="module-panel"><h3>मेरा वॉलेट</h3><div class="module-row"><b>वॉलेट स्थिति:</b> ${esc(active?'सक्रिय':wallet?.status==='frozen'?'अस्थायी रूप से बंद':'सक्रियण लंबित')}<br><b>करेंसी:</b> ${esc(wallet?.currency||'INR')}</div>
      ${active?`<h3 style="margin-top:18px">वॉलेट में राशि जोड़ें (टेस्ट मोड)</h3><p class="muted">केवल निर्धारित राशि चुनें। भुगतान Razorpay टेस्ट मोड में होगा; वास्तविक पैसे न भेजें।</p><label for="walletTopupAmount">राशि चुनें</label><select id="walletTopupAmount"><option value="10000">₹100</option><option value="20000">₹200</option><option value="50000">₹500</option><option value="100000">₹1,000</option></select><button type="button" class="action-btn" id="walletTopupBtn">टेस्ट टॉप-अप करें</button><p class="module-message" id="walletPayMsg" role="status"></p>`: '<p class="muted">वॉलेट सक्रिय होने के बाद ही टॉप-अप उपलब्ध होगा। कृपया एडमिन से संपर्क करें।</p>'}
      <p class="muted">यहाँ केवल डेटाबेस में दर्ज और सत्यापित लेन-देन दिखते हैं।</p><h3>हाल के लेन-देन</h3><div class="module-list">${ledger}</div></section>`;
    const payBtn=document.getElementById('walletTopupBtn');
    if(payBtn) payBtn.addEventListener('click',async()=>{
      const msg=document.getElementById('walletPayMsg');
      const amountPaise=Number(document.getElementById('walletTopupAmount').value);
      payBtn.disabled=true;msg.textContent='सुरक्षित भुगतान ऑर्डर बनाया जा रहा है...';
      try{
        const loaded=await loadRazorpayCheckout();
        if(!loaded) throw new Error('Razorpay Checkout लोड नहीं हुआ। इंटरनेट जाँचें।');
        const {data:orderData,error:orderError}=await client.functions.invoke('create-razorpay-order',{body:{amount_paise:amountPaise}});
        if(orderError) throw orderError;
        if(!orderData?.order_id||!orderData?.key_id) throw new Error(orderData?.error||'भुगतान ऑर्डर नहीं बना।');
        msg.textContent='Razorpay टेस्ट भुगतान विंडो खुल रही है...';
        const checkout=new window.Razorpay({
          key:orderData.key_id,
          amount:orderData.amount,
          currency:orderData.currency,
          name:orderData.name||'Marwar Computer CSC',
          description:orderData.description||'Wallet top-up',
          order_id:orderData.order_id,
          handler:async response=>{
            msg.textContent='भुगतान सत्यापित किया जा रहा है...';
            const {data:verifyData,error:verifyError}=await client.functions.invoke('verify-razorpay-payment',{body:{
              razorpay_order_id:response.razorpay_order_id,
              razorpay_payment_id:response.razorpay_payment_id,
              razorpay_signature:response.razorpay_signature
            }});
            if(verifyError||!verifyData?.success){msg.textContent='भुगतान सत्यापन पूरा नहीं हुआ। कृपया सहायता से संपर्क करें।';return;}
            msg.textContent='टेस्ट भुगतान सत्यापित हुआ और वॉलेट लेजर अपडेट हो गया। पेज रीफ्रेश करके रिकॉर्ड देखें।';
            const refreshed=await client.from('portal_wallet_transactions').select('amount,transaction_type,description,status,created_at').eq('wallet_account_id',wallet.id).order('created_at',{ascending:false}).limit(15);
            if(!refreshed.error){txRows=refreshed.data||[];walletView();}
          },
          modal:{ondismiss:()=>{msg.textContent='भुगतान विंडो बंद की गई। यदि भुगतान किया था तो रिकॉर्ड जाँचें।';}}
        });
        checkout.on('payment.failed',()=>{msg.textContent='टेस्ट भुगतान असफल रहा। कृपया दोबारा प्रयास करें।';});
        checkout.open();
      }catch(error){
        console.error('Wallet top-up error',error);
        msg.textContent='टॉप-अप शुरू नहीं हुआ: '+(error.message||'कृपया बाद में प्रयास करें।');
      }finally{payBtn.disabled=false;}
    });
  }
  async function serviceView(){
    const {data:catalogData,error:catalogError}=await client.from('portal_service_catalog').select('service_name,category,price').eq('active',true).order('category').order('service_name');
    if(catalogError){panel.innerHTML='<section class="module-panel"><h3>सेवा सूची</h3><p class="module-message">सेवा सूची लोड नहीं हुई। एडमिन से catalog SQL सेटअप करवाएँ।</p></section>';return;}
    const allServices=(catalogData||[]).filter(x=>!/(new\s*pan|pan card|pan आवेदन|नया पैन)/i.test(x.service_name)).map(x=>({name:x.service_name,price:Number(x.price),category:x.category}));
    panel.innerHTML=`<section class="module-panel"><h3>सभी सेवाएँ और रेट</h3><p class="muted">हर सेवा का शुरुआती सर्विस चार्ज नीचे दिया गया है। सरकारी/थर्ड-पार्टी फीस, यदि लागू हो, तो अलग से बताई जाएगी। अंतिम भुगतान से पहले कुल राशि दिखाई जाएगी।</p>
      <input id="serviceSearch" type="search" placeholder="सेवा खोजें — PAN, Farmer, Voter, Print...">
      <div id="serviceCatalogCards" class="module-grid"></div>
      <div class="module-panel" style="margin-top:16px"><h3>सेवा चुनें और कुल कीमत देखें</h3><form id="serviceForm">
      <label>सेवा</label><select name="service_name" id="serviceChoice" required><option value="">सेवा चुनें</option>${allServices.map(x=>`<option value="${esc(x.name)}" data-price="${x.price}">${esc(x.name)} — ${money(x.price)}</option>`).join('')}</select>
      <label>मात्रा / पेज (जहाँ लागू हो)</label><input name="quantity" id="serviceQuantity" type="number" min="1" max="100" value="1" required>
      <div class="module-row" style="margin:12px 0"><b>सर्विस चार्ज:</b> <span id="serviceUnitPrice">${money(0)}</span><br><b>कुल सर्विस चार्ज:</b> <span id="serviceTotalPrice">${money(0)}</span><br><span class="muted">अतिरिक्त सरकारी/थर्ड-पार्टी शुल्क लागू होने पर पुष्टि से पहले अलग दिखाया जाएगा।</span></div>
      <label>आवेदन का विवरण</label><textarea name="details" required maxlength="2000" placeholder="आवश्यक जानकारी लिखें। संवेदनशील दस्तावेज़ केवल सुरक्षित निर्देश मिलने पर अपलोड करें।"></textarea>
      <button class="action-btn" type="submit">कीमत देखकर आवेदन भेजें</button><p class="module-message" id="serviceMsg"></p></form></div>
      <h3 style="margin-top:22px">मेरे अनुरोध</h3><div id="serviceList" class="module-list">लोड हो रहा है...</div></section>`;
    const cards=document.getElementById('serviceCatalogCards');
    const renderCards=(query='')=>{
      const filtered=allServices.filter(x=>(x.name+' '+x.category).toLowerCase().includes(query.toLowerCase()));
      cards.innerHTML=filtered.map(x=>`<article class="module-card"><h3>${esc(x.name)}</h3><p>${esc(x.category)}</p><p><b>सर्विस चार्ज: ${money(x.price)}</b></p><button type="button" data-pick-service="${esc(x.name)}">चुनें / Apply</button></article>`).join('')||'<p class="muted">इस नाम की सेवा नहीं मिली।</p>';
      cards.querySelectorAll('[data-pick-service]').forEach(b=>b.addEventListener('click',()=>{document.getElementById('serviceChoice').value=b.dataset.pickService;updateServiceQuote();document.getElementById('serviceForm').scrollIntoView({behavior:'smooth',block:'start'});}));
    };
    const updateServiceQuote=()=>{
      const option=document.getElementById('serviceChoice').selectedOptions[0];
      const price=Number(option?.dataset.price||0),qty=Math.max(1,Number(document.getElementById('serviceQuantity').value||1));
      document.getElementById('serviceUnitPrice').textContent=money(price);
      document.getElementById('serviceTotalPrice').textContent=money(price*qty);
    };
    document.getElementById('serviceSearch').addEventListener('input',e=>renderCards(e.target.value));
    document.getElementById('serviceChoice').addEventListener('change',updateServiceQuote);
    document.getElementById('serviceQuantity').addEventListener('input',updateServiceQuote);
    renderCards();updateServiceQuote();
    await loadServices();
    document.getElementById('serviceForm').addEventListener('submit',async e=>{
      e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const service=allServices.find(x=>x.name===data.get('service_name'));
      if(!service)return;
      const qty=Math.max(1,Number(data.get('quantity')||1)),total=service.price*qty;
      const msg=document.getElementById('serviceMsg');const btn=form.querySelector('button');btn.disabled=true;msg.textContent='आपका आवेदन दर्ज किया जा रहा है...';
      const details='सर्विस चार्ज: '+money(service.price)+' × '+qty+' = '+money(total)+'\\nभुगतान स्थिति: भुगतान की पुष्टि बाकी\\nविवरण: '+data.get('details');
      const {error}=await client.from('portal_service_requests').insert({user_id:user.id,service_name:data.get('service_name'),details});
      btn.disabled=false;if(error){msg.textContent='त्रुटि: '+error.message;return;}
      msg.textContent='आवेदन दर्ज हो गया। कुल सर्विस चार्ज '+money(total)+' है। भुगतान विकल्प सुरक्षित पेमेंट सेटअप के बाद उपलब्ध होगा; अभी वास्तविक भुगतान न करें।';
      form.reset();updateServiceQuote();await loadServices();
    });
  }
  async function loadServices(){
    const box=document.getElementById('serviceList');if(!box)return;
    const {data,error}=await client.from('portal_service_requests').select('tracking_id,service_name,details,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(30);
    if(error){box.textContent='रिकॉर्ड लोड नहीं हुए: '+error.message;return;}
    box.innerHTML=data?.length?data.map(x=>`<div class="module-row"><b>${esc(x.service_name)}</b> <span class="status-pill">${esc(statusText(x.status))}</span><br><span class="muted">ट्रैकिंग: ${esc(x.tracking_id)} • ${esc(new Date(x.created_at).toLocaleDateString('hi-IN'))}</span><br>${esc(x.details)}</div>`).join(''):'<p class="muted">अभी कोई सेवा अनुरोध नहीं है।</p>';
  }


  async function appointmentView(){
    const {data:catalogData,error:catalogError}=await client.from('portal_service_catalog').select('service_name,category').eq('active',true).order('category').order('service_name');
    const services=(catalogData||[]).filter(x=>!/(new\\s*pan|pan card|pan आवेदन|नया पैन)/i.test(x.service_name));
    const options=services.map(x=>'<option value="'+esc(x.service_name)+'">'+esc(x.service_name)+'</option>').join('');
    panel.innerHTML=`<section class="module-panel"><h3>A to Z अपॉइंटमेंट बुकिंग</h3>
      <p class="muted">अपनी जरूरत की सेवा चुनें और सेंटर आने की तारीख व समय का अनुरोध भेजें।</p>
      ${catalogError?'<p class="module-message">सेवा सूची अभी लोड नहीं हुई। आप अन्य सेवा का नाम लिख सकते हैं।</p>':''}
      <form id="appointmentForm">
        <label>सेवा चुनें *</label><select name="service_name" id="appointmentService" required><option value="">सेवा चुनें</option>${options}<option value="अन्य सेवा">अन्य सेवा</option></select>
        <div id="appointmentOtherWrap" hidden><label>सेवा का नाम / काम का विवरण *</label><input name="other_service" id="appointmentOther" maxlength="160" placeholder="जिस काम के लिए आना है"></div>
        <label>आवेदक का नाम *</label><input name="applicant_name" required maxlength="120" value="${esc(name)}" placeholder="अपना पूरा नाम">
        <label>मोबाइल नंबर *</label><input name="mobile" required inputmode="numeric" pattern="[0-9]{10}" maxlength="10" placeholder="10 अंकों का मोबाइल नंबर">
        <label>सेंटर आने की तारीख *</label><input name="appointment_date" type="date" required min="${new Date().toISOString().slice(0,10)}">
        <label>पसंदीदा समय *</label><input name="appointment_time" type="time" required>
        <div class="module-row" style="margin:14px 0;text-align:center"><div class="muted">अपॉइंटमेंट बुकिंग शुल्क</div><div style="font-size:30px;font-weight:700">₹30</div></div>
        <button class="action-btn" type="submit">₹30 शुल्क के साथ बुकिंग अनुरोध भेजें</button>
        <p class="module-message" id="appointmentMsg" role="status"></p>
      </form>
      <p class="muted">बुकिंग तभी पक्की होगी जब ₹30 का भुगतान सफलतापूर्वक सत्यापित होगा। भुगतान सुविधा सक्रिय होने तक यह केवल अनुरोध है; अभी सेंटर आने की पुष्टि नहीं हुई है।</p>
      <h3 style="margin-top:20px">मेरे अपॉइंटमेंट अनुरोध</h3><div id="appointmentList" class="module-list">लोड हो रहा है...</div>
    </section>`;
    const form=document.getElementById('appointmentForm');
    const serviceSelect=document.getElementById('appointmentService');
    const otherWrap=document.getElementById('appointmentOtherWrap');
    serviceSelect.addEventListener('change',()=>{otherWrap.hidden=serviceSelect.value!=='अन्य सेवा';document.getElementById('appointmentOther').required=serviceSelect.value==='अन्य सेवा';});
    async function loadAppointments(){
      const box=document.getElementById('appointmentList');if(!box)return;
      const {data,error}=await client.from('portal_service_requests').select('tracking_id,service_name,details,status,created_at').eq('user_id',user.id).eq('service_name','अपॉइंटमेंट बुकिंग').order('created_at',{ascending:false}).limit(20);
      if(error){box.textContent='अपॉइंटमेंट सूची लोड नहीं हुई: '+error.message;return;}
      box.innerHTML=data?.length?data.map(x=>'<div class="module-row"><b>'+esc(x.tracking_id)+' — '+esc(statusText(x.status))+'</b><br>'+esc(x.details)+'<br><span class="muted">'+esc(new Date(x.created_at).toLocaleString('hi-IN'))+'</span></div>').join(''):'<p class="muted">अभी कोई अपॉइंटमेंट अनुरोध नहीं है।</p>';
    }
    await loadAppointments();
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(form),msg=document.getElementById('appointmentMsg'),btn=form.querySelector('button[type="submit"]');
      const service=fd.get('service_name')==='अन्य सेवा'?String(fd.get('other_service')||'').trim():String(fd.get('service_name')||'');
      if(!service){msg.textContent='कृपया सेवा चुनें।';return;}
      const mobile=String(fd.get('mobile')||'').trim();
      if(!/^[0-9]{10}$/.test(mobile)){msg.textContent='कृपया 10 अंकों का सही मोबाइल नंबर लिखें।';return;}
      const details='सेवा: '+service+'\\nआवेदक: '+String(fd.get('applicant_name')).trim()+'\\nमोबाइल: '+mobile+'\\nआने की तारीख: '+fd.get('appointment_date')+'\\nपसंदीदा समय: '+fd.get('appointment_time')+'\\nअपॉइंटमेंट शुल्क: ₹30\\nभुगतान स्थिति: लंबित — भुगतान सत्यापन के बाद ही बुकिंग पक्की होगी।';
      btn.disabled=true;msg.textContent='अपॉइंटमेंट अनुरोध दर्ज हो रहा है...';
      const {error}=await client.from('portal_service_requests').insert({user_id:user.id,service_name:'अपॉइंटमेंट बुकिंग',details});
      btn.disabled=false;
      if(error){msg.textContent='अनुरोध दर्ज नहीं हुआ: '+error.message;return;}
      msg.textContent='अपॉइंटमेंट अनुरोध दर्ज हो गया। ₹30 का भुगतान अभी सक्रिय नहीं है, इसलिए समय अभी कन्फर्म नहीं हुआ है।';
      form.reset();otherWrap.hidden=true;document.getElementById('appointmentOther').required=false;await loadAppointments();
    });
  }

  function landRecordView(){
    panel.innerHTML=`<section class="module-panel"><h3>खसरा / जमाबंदी / खेत का नक्शा</h3><p class="muted">अपनी जरूरत की जमीन संबंधी सेवा चुनें और जानकारी भरें।</p>
      <form id="landRecordForm">
        <label>सेवा चुनें *</label>
        <select name="land_service" required>
          <option value="">चुनें</option>
          <option value="खसरा नकल">खसरा नकल — ₹60</option>
          <option value="जमाबंदी नकल">जमाबंदी नकल — ₹60</option>
          <option value="खेत का नक्शा">खेत का नक्शा — ₹60</option>
        </select>
        <label>आवेदक का नाम</label><input name="applicant_name" maxlength="120" placeholder="अपना नाम लिखें">
        <label>खाता / खसरा नंबर *</label><input name="khasra_number" required maxlength="80" placeholder="खाता या खसरा नंबर लिखें">
        <label>गाँव *</label><input name="village" required maxlength="120" placeholder="गाँव का नाम लिखें">
        <button class="action-btn" type="submit">आगे बढ़ें</button>
      </form>
      <p class="muted">अगली विंडो में ₹60 भुगतान दिखेगा।</p>
    </section>`;
    const form=document.getElementById('landRecordForm');
    form.addEventListener('submit',e=>{
      e.preventDefault();
      const fd=new FormData(form);
      const service=String(fd.get('land_service')||'');
      const applicant=String(fd.get('applicant_name')||'').trim();
      const khasra=String(fd.get('khasra_number')||'').trim();
      const village=String(fd.get('village')||'').trim();
      panel.innerHTML=`<section class="module-panel"><h3>भुगतान विवरण</h3>
        <p><b>सेवा:</b> ${esc(service)}</p>
        <p><b>नाम:</b> ${esc(applicant||'नहीं दिया गया')}</p>
        <p><b>खाता / खसरा नंबर:</b> ${esc(khasra)}</p>
        <p><b>गाँव:</b> ${esc(village)}</p>
        <div class="module-row" style="margin:14px 0;text-align:center"><div class="muted">कुल राशि</div><div style="font-size:30px;font-weight:700">₹60</div></div>
        <button class="action-btn" type="button" disabled>ऑनलाइन भुगतान जल्द शुरू होगा</button>
        <p class="module-message" role="status">Razorpay अकाउंट की मंजूरी लंबित है। भुगतान सुविधा सक्रिय होने के बाद सफल भुगतान पर अपना खाता राजस्थान की वेबसाइट खुलेगी। अभी कोई राशि जमा न करें।</p>
        <button type="button" class="action-btn" id="landBackBtn">वापस जाएँ</button>
      </section>`;
      document.getElementById('landBackBtn').addEventListener('click',landRecordView);
    });
  }

  async function panStatusView(){
    panel.innerHTML='<section class="module-panel"><h3>मेरे PAN आवेदन की स्थिति</h3><p class="muted">यहाँ आपके Form 93 आवेदन की वर्तमान स्थिति और रसीद दिखाई देगी।</p><div id="panStatusList">आवेदन की स्थिति लोड हो रही है...</div></section>';
    const list=document.getElementById('panStatusList');
    const {data:apps,error}=await client.from('portal_pan_applications').select('id,tracking_id,applicant_name,status,admin_note,acknowledgement_no,receipt_path,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(30);
    if(error){list.textContent='आवेदन स्थिति लोड नहीं हुई: '+error.message;return;}
    const statusHindi={received:'प्राप्त',under_review:'जाँच जारी',submitted:'PAN सेवा प्रदाता को भेजा गया',completed:'पूरा',rejected:'अस्वीकृत'};
    const rows=await Promise.all((apps||[]).map(async a=>{
      let receipt='<span class="muted">रसीद अभी उपलब्ध नहीं है।</span>';
      if(a.receipt_path){const {data, error:receiptError}=await client.storage.from('portal-pan-private').createSignedUrl(a.receipt_path,600);if(data?.signedUrl)receipt='<a href="'+esc(data.signedUrl)+'" target="_blank" rel="noopener">रसीद देखें / डाउनलोड करें</a>';else receipt='<span class="muted">रसीद लिंक नहीं खुला: '+esc(receiptError?.message||'कृपया बाद में प्रयास करें')+'</span>';}
      return '<div class="module-row"><b>'+esc(a.tracking_id)+'</b> • <span class="status-pill">'+esc(statusHindi[a.status]||a.status)+'</span><br>आवेदक: '+esc(a.applicant_name)+'<br>आवेदन दिनांक: '+esc(new Date(a.created_at).toLocaleDateString('hi-IN'))+'<br>'+(a.acknowledgement_no?'Acknowledgement नंबर: '+esc(a.acknowledgement_no)+'<br>':'')+(a.admin_note?'<span class="muted">सेंटर का संदेश: '+esc(a.admin_note)+'</span><br>':'')+receipt+'</div>';
    }));
    list.innerHTML=rows.length?rows.join(''):'<p class="muted">अभी आपके नाम से कोई PAN Form 93 आवेदन जमा नहीं है।</p>';
  }

  async function panView(){
    panel.innerHTML='<section class="module-panel"><h3>नया PAN कार्ड आवेदन — Form 93</h3><p class="muted">यह फॉर्म केवल भारतीय नागरिक के व्यक्तिगत नए PAN आवेदन के लिए है। सभी जानकारी दस्तावेज़ के अनुसार भरें।</p><p><b>सर्विस चार्ज: ₹200</b></p><p class="muted">आवेदन जमा करने पर कोई ऑनलाइन भुगतान नहीं होगा। सेंटर द्वारा जाँच और आगे की प्रक्रिया की जाएगी।</p>'+
    (appErr?'<p class="module-message">आवेदन सूची लोड नहीं हुई: '+esc(appErr.message)+'</p>':'')+
    '<form id="pan93Form">'+
    '<h3>भाग A — आवेदक का विवरण</h3>'+
    '<label>पहला नाम *</label><input name="first_name" required maxlength="80">'+
    '<label>मध्य नाम</label><input name="middle_name" maxlength="80">'+
    '<label>अंतिम नाम *</label><input name="last_name" required maxlength="80">'+
    '<label>आधार के अनुसार पूरा नाम *</label><input name="aadhaar_name" required maxlength="160">'+
    '<label>लिंग *</label><select name="gender" required><option value="">चुनें</option><option>पुरुष</option><option>महिला</option><option>अन्य</option></select>'+
    '<label>जन्म तिथि *</label><input name="dob" type="date" required>'+
    '<label>आधार नंबर *</label><input name="aadhaar" inputmode="numeric" pattern="[0-9]{12}" maxlength="12" required>'+
    '<label>मोबाइल नंबर *</label><input name="mobile" inputmode="tel" maxlength="15" required>'+
    '<label>ईमेल</label><input name="email" type="email" maxlength="120">'+
    '<label>आवासीय स्थिति *</label><select name="residential_status" required><option value="Resident">Resident</option><option value="Non Resident">Non Resident</option><option value="Resident but not ordinarily resident">Resident but not ordinarily resident</option></select>'+
    '<h3>आवासीय पता</h3><label>मकान / फ्लैट / भवन *</label><input name="res_flat" required><label>सड़क / गली *</label><input name="res_street" required><label>डाकघर *</label><input name="res_post_office" required><label>क्षेत्र / मोहल्ला *</label><input name="res_locality" required><label>जिला *</label><input name="res_district" required><label>राज्य *</label><input name="res_state" required value="Rajasthan"><label>देश *</label><input name="res_country" required value="India"><label>पिन कोड *</label><input name="res_pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>'+
    '<h3>भाग B — आय का स्रोत *</h3><p class="muted">लागू सभी विकल्प चुनें।</p><div><label><input type="checkbox" name="income" value="Salary"> वेतन</label><label><input type="checkbox" name="income" value="Business/Profession"> व्यवसाय / पेशा</label><label><input type="checkbox" name="income" value="House Property"> मकान संपत्ति</label><label><input type="checkbox" name="income" value="Capital Gains"> पूंजीगत लाभ</label><label><input type="checkbox" name="income" value="Other Sources"> अन्य स्रोत</label><label><input type="checkbox" name="income" value="No Income"> कोई आय नहीं</label></div>'+
    '<h3>भाग C — माता-पिता का विवरण</h3><label>क्या आवेदक एकल अभिभावक की संतान है? *</label><select name="single_parent" required><option value="No">नहीं</option><option value="Yes">हाँ</option></select><label>पिता का पहला नाम</label><input name="father_first"><label>पिता का मध्य नाम</label><input name="father_middle"><label>पिता का अंतिम नाम</label><input name="father_last"><label>माता का पहला नाम</label><input name="mother_first"><label>माता का मध्य नाम</label><input name="mother_middle"><label>माता का अंतिम नाम</label><input name="mother_last"><label>PAN कार्ड पर किसका नाम छापना है? *</label><select name="parent_print" required><option value="Father">पिता</option><option value="Mother">माता</option></select>'+
    '<h3>भाग D — AO Code</h3><label>Area Code</label><input name="ao_area" maxlength="3"><label>AO Type</label><input name="ao_type" maxlength="2"><label>Range Code</label><input name="ao_range" maxlength="3"><label>AO Number</label><input name="ao_number" maxlength="2">'+
    '<h3>भाग E — प्रतिनिधि निर्धारण (यदि लागू हो)</h3><label>प्रतिनिधि का नाम</label><input name="ra_name"><label>प्रतिनिधि PAN / Aadhaar</label><input name="ra_id"><label>प्रतिनिधि का पूरा पता</label><textarea name="ra_address" rows="3"></textarea><label>प्रतिनिधि मोबाइल</label><input name="ra_mobile"><label>प्रतिनिधि ईमेल</label><input name="ra_email" type="email">'+
    '<h3>भाग F — पत्राचार का पता</h3><label>पत्राचार का पता *</label><select name="communication_address" required><option value="Residence">आवासीय</option><option value="Representative Assessee">प्रतिनिधि</option><option value="Office">कार्यालय</option></select>'+
    '<h3>भाग G — दस्तावेज़ अपलोड</h3><p class="muted">फाइल JPG, PNG या PDF हो; प्रत्येक फाइल अधिकतम 5 MB। ये दस्तावेज़ निजी स्टोरेज में रखे जाएंगे।</p><label>पहचान प्रमाण (POI) *</label><input name="poi" type="file" accept="image/jpeg,image/png,application/pdf" required><label>पता प्रमाण (POA) *</label><input name="poa" type="file" accept="image/jpeg,image/png,application/pdf" required><label>जन्मतिथि प्रमाण (DOB) *</label><input name="dob_proof" type="file" accept="image/jpeg,image/png,application/pdf" required><label>पासपोर्ट साइज फोटो *</label><input name="photo" type="file" accept="image/jpeg,image/png" required><label>हस्ताक्षर / अंगूठा निशान</label><input name="signature" type="file" accept="image/jpeg,image/png">'+
    '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:14px"><input type="checkbox" name="declaration" required> मैं पुष्टि करता/करती हूँ कि दी गई जानकारी सही है और दस्तावेज़ मेरे हैं। *</label>'+
    '<button class="action-btn" type="submit">Form 93 आवेदन जमा करें</button><p class="module-message" id="pan93Msg" role="status"></p></form></section>';
    const form=document.getElementById('pan93Form');
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const msg=document.getElementById('pan93Msg'),btn=form.querySelector('button[type="submit"]');
      const fd=new FormData(form), incomes=fd.getAll('income');
      if(!incomes.length){msg.textContent='भाग B में आय का कम से कम एक विकल्प चुनें।';return;}
      const obj={};for(const [k,v] of fd.entries()){if(v instanceof File)continue;if(k==='income')continue;obj[k]=String(v).trim();}
      obj.income_sources=incomes;
      const applicant=[obj.first_name,obj.middle_name,obj.last_name].filter(Boolean).join(' ');
      const files=['poi','poa','dob_proof','photo','signature'].filter(k=>fd.get(k) instanceof File && fd.get(k).size>0);
      for(const k of files){const file=fd.get(k);if(file.size>5242880){msg.textContent='हर फाइल 5 MB से कम होनी चाहिए।';return;}if(!['image/jpeg','image/png','application/pdf'].includes(file.type)){msg.textContent='फाइल का प्रकार सही नहीं है।';return;}}
      btn.disabled=true;msg.textContent='आवेदन सुरक्षित रूप से जमा हो रहा है...';
      try{
        const appId=crypto.randomUUID();
        const paths={};
        for(const key of files){
          const file=fd.get(key),ext=(file.name.split('.').pop()||'file').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8);
          const path=user.id+'/'+appId+'/'+key+'-'+Date.now()+'.'+ext;
          const {error:upErr}=await client.storage.from('portal-pan-private').upload(path,file,{contentType:file.type,upsert:false});
          if(upErr)throw upErr;
          paths[key]=path;
        }
        const {data:created,error}=await client.from('portal_pan_applications').insert({id:appId,user_id:user.id,applicant_name:applicant,form_data:obj,document_paths:paths}).select('id,tracking_id').single();
        if(error)throw error;
        msg.textContent='आवेदन सफलतापूर्वक जमा हो गया। ट्रैकिंग नंबर: '+created.tracking_id+'। सर्विस चार्ज ₹200। ऑनलाइन भुगतान नहीं लिया गया है।';
        form.reset();setTimeout(()=>panStatusView(),1200);
      }catch(err){console.error(err);msg.textContent='आवेदन जमा नहीं हुआ: '+(err.message||'कृपया पुनः प्रयास करें।');}
      finally{btn.disabled=false;}
    });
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
  root.querySelectorAll('[data-open]').forEach(btn=>btn.addEventListener('click',()=>{const key=btn.dataset.open;if(key==='wallet')walletView();if(key==='service')serviceView();if(key==='pan')panView();if(key==='pan-status')panStatusView();if(key==='print')printView();if(key==='appointment')appointmentView();if(key==='land-record')landRecordView();}));
  if(isAdmin){
    document.getElementById('openAdminPanel')?.addEventListener('click',adminView);
  }
  async function adminView(){
    panel.innerHTML='<section class="module-panel"><h3>एडमिन पैनल</h3><p class="muted">अनुरोध और प्रिंट ऑर्डर की स्थिति यहाँ से अपडेट करें।</p><div id="adminData">रिकॉर्ड लोड हो रहे हैं...</div></section>';
    const box=document.getElementById('adminData');
    const [sr,po,wa,cat]=await Promise.all([
      client.from('portal_service_requests').select('id,tracking_id,user_id,service_name,details,status,created_at').order('created_at',{ascending:false}).limit(100),
      client.from('portal_print_orders').select('id,order_number,user_id,item_type,quantity,details,status,created_at').order('created_at',{ascending:false}).limit(100),
      client.from('portal_wallet_accounts').select('id,user_id,currency,status,created_at').order('created_at',{ascending:false}).limit(200),
      client.from('portal_service_catalog').select('id,service_name,category,price,active').order('category').order('service_name')
    ]);
    if(sr.error||po.error||wa.error||cat.error){box.textContent='रिकॉर्ड लोड नहीं हुए: '+(sr.error?.message||po.error?.message||wa.error?.message||cat.error?.message);return;}
    const options='<option value="received">प्राप्त</option><option value="in_progress">काम जारी</option><option value="completed">पूरा</option><option value="rejected">अस्वीकृत</option><option value="cancelled">रद्द</option>';
    const services=(sr.data||[]).map(x=>'<div class="module-row"><b>'+esc(x.service_name)+'</b> • '+esc(x.tracking_id)+'<br><span class="muted">ग्राहक ID: '+esc(x.user_id)+' • '+esc(new Date(x.created_at).toLocaleString('hi-IN'))+'</span><br>'+esc(x.details)+'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:9px"><select data-admin-status="service" data-id="'+esc(x.id)+'">'+options.replace('value="'+x.status+'"','value="'+x.status+'" selected')+'</select><button class="action-btn" data-save-status="service" data-id="'+esc(x.id)+'">स्थिति सेव करें</button></div></div>').join('')||'<p class="muted">कोई सेवा अनुरोध नहीं है।</p>';
    const prints=(po.data||[]).map(x=>'<div class="module-row"><b>'+esc(x.item_type)+'</b> • '+esc(x.order_number)+'<br><span class="muted">ग्राहक ID: '+esc(x.user_id)+' • मात्रा: '+esc(x.quantity)+' • '+esc(new Date(x.created_at).toLocaleString('hi-IN'))+'</span><br>'+esc(x.details||'कोई अतिरिक्त विवरण नहीं')+'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:9px"><select data-admin-status="print" data-id="'+esc(x.id)+'">'+options.replace('value="'+x.status+'"','value="'+x.status+'" selected')+'</select><button class="action-btn" data-save-status="print" data-id="'+esc(x.id)+'">स्थिति सेव करें</button></div></div>').join('')||'<p class="muted">कोई प्रिंट ऑर्डर नहीं है।</p>';
    const wallets=(wa.data||[]).map(x=>'<div class="module-row"><b>ग्राहक वॉलेट</b> • '+esc(x.status==='active'?'सक्रिय':x.status==='frozen'?'फ्रीज़':'लंबित')+'<br><span class="muted">ग्राहक ID: '+esc(x.user_id)+' • करेंसी: '+esc(x.currency)+'</span><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:9px"><select data-wallet-status data-user="'+esc(x.user_id)+'"><option value="pending" '+(x.status==='pending'?'selected':'')+'>लंबित रखें</option><option value="active" '+(x.status==='active'?'selected':'')+'>वॉलेट सक्रिय करें</option><option value="frozen" '+(x.status==='frozen'?'selected':'')+'>वॉलेट फ्रीज़ करें</option></select><button class="action-btn" data-save-wallet="'+esc(x.user_id)+'">वॉलेट स्थिति सेव करें</button></div></div>').join('')||'<p class="muted">कोई वॉलेट रिकॉर्ड नहीं मिला।</p>';
    const catalog=(cat.data||[]).map(x=>'<div class="module-row"><b>'+esc(x.service_name)+'</b> <span class="muted">('+esc(x.category)+')</span><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px"><label>रेट ₹ <input type="number" min="0" max="100000" step="1" data-catalog-price="'+esc(x.id)+'" value="'+Number(x.price)+'" style="width:100px"></label><label><input type="checkbox" data-catalog-active="'+esc(x.id)+'" '+(x.active?'checked':'')+'> सेवा चालू</label><button class="action-btn" data-save-catalog="'+esc(x.id)+'">रेट सेव करें</button></div></div>').join('')||'<p class="muted">सेवा सूची खाली है।</p>';

    const {data:panRows,error:panError}=await client.from('portal_pan_applications').select('id,tracking_id,user_id,applicant_name,form_data,document_paths,status,admin_note,acknowledgement_no,receipt_path,created_at').order('created_at',{ascending:false}).limit(100);
    let panCards='';
    if(panError){panCards='<p class="module-message">PAN आवेदन लोड नहीं हुए: '+esc(panError.message)+'</p>';}
    else if(panRows?.length){
      panCards=(await Promise.all(panRows.map(async a=>{
        const docLabels={poi:'पहचान प्रमाण (POI)',poa:'पता प्रमाण (POA)',dob_proof:'जन्मतिथि प्रमाण',photo:'आवेदक का फोटो',signature:'हस्ताक्षर'};
        const docItems=await Promise.all(Object.entries(a.document_paths||{}).map(async ([key,path])=>{
          const {data,error}=await client.storage.from('portal-pan-private').createSignedUrl(path,600);
          if(!data?.signedUrl)return '<p class="muted">'+esc(docLabels[key]||key)+': '+esc(error?.message||'फाइल लिंक नहीं मिला')+'</p>';
          const label=docLabels[key]||key;
          const isImage=/\\.(jpg|jpeg|png)$/i.test(path);
          const preview=(key==='photo'||key==='signature')&&isImage?'<br><img src="'+esc(data.signedUrl)+'" alt="'+esc(label)+'" style="display:block;max-width:180px;max-height:180px;object-fit:contain;border:1px solid #ccc;border-radius:6px;margin-top:6px">':'';
          return '<div style="padding:8px 0;border-bottom:1px solid #ddd"><a href="'+esc(data.signedUrl)+'" target="_blank" rel="noopener">'+esc(label)+' — खोलें / डाउनलोड करें</a>'+preview+'</div>';
        }));
        const fd=a.form_data||{};
        const fieldLabels={first_name:'पहला नाम',middle_name:'मध्य नाम',last_name:'अंतिम नाम',aadhaar_name:'आधार के अनुसार नाम',gender:'लिंग',dob:'जन्मतिथि',aadhaar:'आधार नंबर',mobile:'मोबाइल नंबर',email:'ईमेल',residential_status:'आवासीय स्थिति',res_flat:'मकान / फ्लैट',res_street:'सड़क / गली',res_post_office:'डाकघर',res_locality:'क्षेत्र / मोहल्ला',res_district:'जिला',res_state:'राज्य',res_country:'देश',res_pin:'पिन कोड',income_sources:'आय का स्रोत',single_parent:'एकल अभिभावक',father_first:'पिता का पहला नाम',father_middle:'पिता का मध्य नाम',father_last:'पिता का अंतिम नाम',mother_first:'माता का पहला नाम',mother_middle:'माता का मध्य नाम',mother_last:'माता का अंतिम नाम',parent_print:'PAN पर छपने वाला अभिभावक',ao_area:'AO Area Code',ao_type:'AO Type',ao_range:'AO Range Code',ao_number:'AO Number',ra_name:'प्रतिनिधि का नाम',ra_id:'प्रतिनिधि PAN / Aadhaar',ra_address:'प्रतिनिधि का पता',ra_mobile:'प्रतिनिधि मोबाइल',ra_email:'प्रतिनिधि ईमेल',communication_address:'पत्राचार का पता',declaration:'घोषणा'};
        const fieldRows=Object.entries(fd).filter(([k,v])=>v!==''&&v!==null&&v!==undefined).map(([k,v])=>'<div style="padding:7px 0;border-bottom:1px solid #e5e5e5"><b>'+esc(fieldLabels[k]||k)+'</b><br>'+esc(Array.isArray(v)?v.join(', '):(k==='declaration'?'स्वीकार किया':String(v)))+'</div>').join('');
        return '<article class="module-row"><b>'+esc(a.tracking_id)+' — '+esc(a.applicant_name)+'</b><br><span class="muted">ग्राहक UID: '+esc(a.user_id)+' • '+esc(new Date(a.created_at).toLocaleString('hi-IN'))+'</span>'+
          '<details style="margin-top:8px"><summary>पूरा Form 93 आवेदन — साफ़ विवरण में देखें</summary><div style="margin-top:10px">'+fieldRows+'</div></details>'+
          '<h4 style="margin:12px 0 4px">संलग्न दस्तावेज़ / फोटो / हस्ताक्षर</h4><div>'+(docItems.length?docItems.join(''):'<p class="muted">कोई दस्तावेज़ अपलोड नहीं मिला।</p>')+'</div>'+
          '<label>आवेदन स्थिति</label><select data-pan-status="'+esc(a.id)+'"><option value="received" '+(a.status==='received'?'selected':'')+'>प्राप्त</option><option value="under_review" '+(a.status==='under_review'?'selected':'')+'>जाँच जारी</option><option value="submitted" '+(a.status==='submitted'?'selected':'')+'>सेवा प्रदाता को भेजा</option><option value="completed" '+(a.status==='completed'?'selected':'')+'>पूरा</option><option value="rejected" '+(a.status==='rejected'?'selected':'')+'>अस्वीकृत</option></select>'+
          '<label>Acknowledgement नंबर</label><input data-pan-ack="'+esc(a.id)+'" value="'+esc(a.acknowledgement_no||'')+'" maxlength="100">'+
          '<label>ग्राहक के लिए नोट</label><textarea data-pan-note="'+esc(a.id)+'" rows="2">'+esc(a.admin_note||'')+'</textarea>'+
          '<label>रसीद / Acknowledgement PDF या फोटो अपलोड</label><input type="file" data-pan-receipt="'+esc(a.id)+'" accept="application/pdf,image/jpeg,image/png">'+
          '<button type="button" class="action-btn" data-pan-save="'+esc(a.id)+'">स्थिति / नोट / रसीद सेव करें</button>'+
          (a.receipt_path?'<p>पहले की रसीद अपलोड है। ग्राहक इसे अपने PAN आवेदन में देख सकता है।</p>':'')+'</article>';
      }))).join('');
    } else panCards='<p class="muted">अभी कोई Form 93 आवेदन नहीं आया है।</p>';

    box.innerHTML='<h3>सेवा रेट प्रबंधन</h3><p class="muted">यहाँ से प्रत्येक सेवा का रेट बदलें या सेवा चालू/बंद करें।</p><div class="module-list">'+catalog+'</div><h3 style="margin-top:22px">वॉलेट प्रबंधन</h3><p class="muted">यह बदलाव केवल सुरक्षित एडमिन RPC से होगा।</p><div class="module-list">'+wallets+'</div><h3 style="margin-top:22px">CSC सेवा अनुरोध</h3><div class="module-list">'+services+'</div><h3 style="margin-top:22px">PAN Form 93 आवेदन</h3><div class="module-list">'+panCards+'</div><h3 style="margin-top:22px">प्रिंट ऑर्डर</h3><div class="module-list">'+prints+'</div><p class="module-message" id="adminMsg"></p>';

    box.querySelectorAll('[data-pan-save]').forEach(btn=>btn.addEventListener('click',async()=>{
      const id=btn.dataset.panSave, msg=document.getElementById('adminMsg');
      const status=box.querySelector('[data-pan-status="'+id+'"]').value;
      const ack=box.querySelector('[data-pan-ack="'+id+'"]').value.trim();
      const note=box.querySelector('[data-pan-note="'+id+'"]').value.trim();
      const file=box.querySelector('[data-pan-receipt="'+id+'"]').files[0];
      btn.disabled=true;msg.textContent='PAN आवेदन अपडेट हो रहा है...';
      try{
        const patch={status,acknowledgement_no:ack,admin_note:note,updated_at:new Date().toISOString()};
        if(file){
          if(file.size>5242880)throw new Error('रसीद फाइल 5 MB से कम होनी चाहिए।');
          if(!['application/pdf','image/jpeg','image/png'].includes(file.type))throw new Error('रसीद PDF, JPG या PNG होनी चाहिए।');
          const app=panRows.find(x=>x.id===id);
          const ext=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg';
          const path=app.user_id+'/'+app.id+'/receipt-'+Date.now()+'.'+ext;
          const {error:upErr}=await client.storage.from('portal-pan-private').upload(path,file,{contentType:file.type,upsert:false});
          if(upErr)throw upErr;
          patch.receipt_path=path;
        }
        const {error}=await client.from('portal_pan_applications').update(patch).eq('id',id);
        if(error)throw error;
        msg.textContent='PAN आवेदन अपडेट हो गया। ग्राहक अपने पैनल में स्थिति और रसीद देख सकेगा।';
        await adminView();
      }catch(err){msg.textContent='अपडेट नहीं हुआ: '+(err.message||'त्रुटि');}
      finally{btn.disabled=false;}
    }));

    box.querySelectorAll('[data-save-catalog]').forEach(btn=>btn.addEventListener('click',async()=>{
      const id=btn.dataset.saveCatalog, priceInput=box.querySelector('input[data-catalog-price="'+id+'"]'), activeInput=box.querySelector('input[data-catalog-active="'+id+'"]'), msg=document.getElementById('adminMsg');
      const price=Number(priceInput.value);if(!Number.isFinite(price)||price<0||price>100000){msg.textContent='कृपया सही रेट भरें।';return;}
      btn.disabled=true;msg.textContent='सेवा रेट सेव हो रहा है...';
      const {error}=await client.from('portal_service_catalog').update({price,active:activeInput.checked,updated_at:new Date().toISOString()}).eq('id',id);
      btn.disabled=false;if(error){msg.textContent='रेट सेव नहीं हुआ: '+error.message;return;}
      msg.textContent='सेवा रेट अपडेट हो गया।';await adminView();
    }));
    box.querySelectorAll('[data-save-wallet]').forEach(btn=>btn.addEventListener('click',async()=>{
      const userId=btn.dataset.saveWallet;
      const select=box.querySelector('select[data-wallet-status][data-user="'+userId+'"]');
      const msg=document.getElementById('adminMsg');
      btn.disabled=true;msg.textContent='वॉलेट स्थिति अपडेट हो रही है...';
      const {error}=await client.rpc('portal_admin_set_wallet_status',{p_user_id:userId,p_status:select.value});
      btn.disabled=false;
      if(error){msg.textContent='वॉलेट अपडेट नहीं हुआ: '+error.message;return;}
      msg.textContent='वॉलेट स्थिति सफलतापूर्वक अपडेट हो गई।';
      await adminView();
    }));
    box.querySelectorAll('[data-save-status]').forEach(btn=>btn.addEventListener('click',async()=>{
      const kind=btn.dataset.saveStatus, id=btn.dataset.id, select=box.querySelector('select[data-admin-status="'+kind+'"][data-id="'+id+'"]');
      btn.disabled=true;const table=kind==='service'?'portal_service_requests':'portal_print_orders';
      const {error}=await client.from(table).update({status:select.value,updated_at:new Date().toISOString()}).eq('id',id);
      btn.disabled=false;const msg=document.getElementById('adminMsg');
      if(error){msg.textContent='अपडेट नहीं हुआ: '+error.message;return;}
      msg.textContent='स्थिति सफलतापूर्वक अपडेट हो गई।';await adminView();
    }));
  }
};