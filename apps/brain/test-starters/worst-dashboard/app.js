// Written badly on purpose: this is a test project for FreeAgentCoder's testers.
document.getElementById('new-invoice').onclick = function () {
  document.getElementById('overlay').className = 'overlay show';
};

// The dialog's X is wired to an id that is not on the page, so the dialog never closes.
var closer = document.getElementById('close-the-dialog');
if (closer) {
  closer.onclick = function () {
    document.getElementById('overlay').className = 'overlay';
  };
}

var reminders = document.getElementsByClassName('remind');
for (var i = 0; i < reminders.length; i++) {
  reminders[i].onclick = function () {
    // Says nothing to the person, and reminds a paid invoice just the same.
    console.log('reminder sent');
  };
}
