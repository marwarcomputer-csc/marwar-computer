// Portal modules. This file only reads the signed-in user's own RLS-protected profile and wallet metadata.
(async function(){
  const root=document.getElementById('portalModules');
  if(!root || !window.supabase) return;
  const client=window.supabase.createClient('https://kyzewvwfqtcsgfsnhuhm.supabase.co','sb_publishable_J1mCSKF7wzSGdihIph6ENA_ZfbEpeQW');
  const {data:{session}}=await client.auth.getSession();
  if(!session) return;
  const user=session.user;
  const {data:profile,error}=await client.from('portal_profiles').select('display_name,role,requested_role,approval_status').eq('user_id',user.id).maybeSingle();
  const {data:wallet}=await client.from('portal_wallet_accounts').select('currency,status').eq('user_id',user.id).maybeSingle();
  const name=(profile&&profile.display_name)||user.user_metadata?.full_name||user.email||'ग्राहक';
  const role=profile?.role==='admin'?'एडमिन':profile?.role==='operator'?'ऑपरेटर':'ग्राहक';
  const status=profile?.approval_status==='pending'?'ऑपरेटर अनुरोध एडमिन की मंजूरी के लिए लंबित है':profile?.approval_status==='blocked'?'आपका अकाउंट फिलहाल रोक दिया गया है':'अकाउंट सक्रिय';
  const walletStatus=wallet?.status==='active'?'वॉलेट सक्रिय':'वॉलेट सेटअप/सक्रियण बाकी';
  root.innerHTML='<div class="panel" style="margin-top:16px"><h2>मेरा अकाउंट</h2><p class="muted">'+name.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+' • '+role+' • '+status+'</p><div class="tiles"><div class="tile"><strong>वॉलेट स्थिति</strong><p>'+walletStatus+' ('+(wallet?.currency||'INR')+')</p></div><div class="tile"><strong>CSC सेवा आवेदन</strong><p>नया आवेदन दर्ज करें और Tracking ID से स्थिति देखें।</p><a class="smallbtn" href="../customer-services.html">आवेदन पोर्टल खोलें</a></div><div class="tile"><strong>प्रिंट ऑर्डर</strong><p>PVC कार्ड और Farmer ID प्रिंट ऑर्डर मॉड्यूल अगले चरण में जोड़ा जाएगा।</p><span class="muted">जल्द उपलब्ध</span></div></div></div>';
  if(error) root.insertAdjacentHTML('beforeend','<p class="muted">प्रोफाइल टेबल अभी सेटअप नहीं हुई है। Supabase SQL Editor में portal/schema.sql चलाएँ।</p>');
})();