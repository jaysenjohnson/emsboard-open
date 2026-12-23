/* One-time move of the saved login from its old name (als_token) to emsboard_token. */
(function(){
  try{
    var o=localStorage.getItem('als_token');
    if(o){
      if(!localStorage.getItem('emsboard_token')) localStorage.setItem('emsboard_token',o);
      localStorage.removeItem('als_token');
    }
  }catch(e){}
})();
