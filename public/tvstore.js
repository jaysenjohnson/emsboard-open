/* TV page keeps its own saved-login slots so it never touches the admin app's login. */
(function(){
  var M={emsboard_token:'tv_emsboard_token',token:'tv_token'};
  var G=Storage.prototype.getItem,S=Storage.prototype.setItem,R=Storage.prototype.removeItem;
  function k(o,key){ return (o===window.localStorage&&M[key])||key; }
  Storage.prototype.getItem=function(key){ return G.call(this,k(this,key)); };
  Storage.prototype.setItem=function(key,v){ return S.call(this,k(this,key),v); };
  Storage.prototype.removeItem=function(key){ return R.call(this,k(this,key)); };
})();
