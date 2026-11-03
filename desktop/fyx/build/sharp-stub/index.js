'use strict';

// The voice library loads an image library it never calls when it speaks. This stands in for it: 19 MB less to install.
module.exports = () => {
    throw new Error('Fyx has no image library.');
};
